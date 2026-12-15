
import { getStore } from "@netlify/blobs";
import { consultarOfertaPorId } from "./shopee.mjs";
import { pick } from "./logic.mjs";

// Ate 16 consultas/dia: 8 por execucao, duas execucoes.
// Uma oferta encontrada e revista a cada sete dias;
// falhas e ausencias podem ser conferidas novamente apos 24h.
const MAX_POR_RODADA = 8;
const MAX_EXAMINADOS = 80;
const PARALELISMO = 3;
const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;
const HISTORICO_MAX = 180;

function extrairIds(id) {
  const match = /^shopee-([1-9][0-9]{0,18})-([1-9][0-9]{0,18})$/.exec(String(id || ""));
  return match ? { shopId: match[1], itemId: match[2] } : null;
}

function numeroPositivo(n) {
  const valor = Number(n);
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

function dataValida(s) {
  const n = Date.parse(String(s || ""));
  return Number.isFinite(n) ? n : null;
}

function precisaVerificar(registro, agora) {
  const v = registro?.verificacaoShopee;
  const tentativa = dataValida(v?.consultadoEm);
  if (tentativa === null) return true;
  const intervalo = v?.estado === "oferta_encontrada" || v?.estado === "fora_dos_criterios"
    ? SEMANA_MS
    : DIA_MS;
  return agora - tentativa >= intervalo && tentativa <= agora;
}

function atualizarRegistro(registro, oferta, estado, instante) {
  const anterior = Array.isArray(registro.historicoPrecos)
    ? registro.historicoPrecos
    : [];

  const verificado = {
    ...registro,
    verificacaoShopee: {
      estado,
      consultadoEm: instante,
      ultimaOfertaEncontradaEm:
        (estado === "oferta_encontrada" || estado === "fora_dos_criterios")
          ? instante
          : (registro.verificacaoShopee?.ultimaOfertaEncontradaEm || null)
    },
    // A API de afiliados nao confirma estoque de todas as variacoes.
    disponibilidadeConfirmada: false
  };

  if (estado !== "oferta_encontrada" || !oferta) {
    return { registro: verificado, precoAlterado: false };
  }

  const precoNovo = numeroPositivo(oferta.preco);
  const precoAntigo = numeroPositivo(registro.ultimoPrecoInformado);
  if (precoNovo === null) {
    return { registro: verificado, precoAlterado: false };
  }
  const mudou = precoAntigo === null ||
    Math.round(precoNovo * 100) !== Math.round(precoAntigo * 100);

  const historico = [...anterior];
  if (mudou || historico.length === 0) {
    historico.push({ valor: precoNovo, coletadoEm: instante });
  }

  return {
    precoAlterado: mudou,
    registro: {
      ...verificado,
      dados: { ...registro.dados, ...oferta, atualizado: instante },
      ultimoPrecoInformado: precoNovo,
      precoColetadoEm: instante,
      historicoPrecos: historico.slice(-HISTORICO_MAX)
    }
  };
}

export default async function handler() {
  console.log("ACHALUME: VERIFICACAO INDIVIDUAL DE OFERTAS");

  const resumo = {
    cadastrados: 0,
    examinados: 0,
    selecionados: 0,
    encontrados: 0,
    foraDosCriterios: 0,
    naoLocalizados: 0,
    inconclusivos: 0,
    errosAPI: 0,
    precosAlterados: 0,
    conflitos: 0,
    chamadasOpenAI: 0
  };

  try {
    if (!process.env.SHOPEE_APP_ID || !process.env.SHOPEE_APP_SECRET) {
      console.warn("Shopee nao configurada; verificacao ignorada.");
      return new Response("Shopee nao configurada", { status: 200 });
    }

    const arquivo = getStore("achalume-produtos");
    const { blobs } = await arquivo.list({ prefix: "produto/" });
    const chaves = blobs.map(b => b.key).sort();
    const agora = Date.now();
    resumo.cadastrados = chaves.length;

    // Rodizio do ponto de partida a cada 12 horas, para nao
    // percorrer sempre as mesmas chaves num catalogo grande.
    const slot = Math.floor(agora / (12 * 60 * 60 * 1000));
    const inicio = chaves.length ? (slot * MAX_EXAMINADOS) % chaves.length : 0;
    const fila = [];

    for (let i = 0; i < Math.min(chaves.length, MAX_EXAMINADOS); i++) {
      if (fila.length >= MAX_POR_RODADA) break;
      const key = chaves[(inicio + i) % chaves.length];
      const leitura = await arquivo.getWithMetadata(key, {
        type: "json",
        consistency: "strong"
      });
      resumo.examinados++;

      if (!leitura?.data || !extrairIds(leitura.data.id)) continue;
      if (!precisaVerificar(leitura.data, agora)) continue;

      fila.push({ key, etag: leitura.etag, registro: leitura.data });
    }

    resumo.selecionados = fila.length;

    async function verificar(entrada) {
      const { key, etag, registro } = entrada;
      const ids = extrairIds(registro.id);
      const instante = new Date().toISOString();
      let estado = "erro_api";
      let oferta = null;
      let falha = null;

      try {
        const item = await consultarOfertaPorId(ids.shopId, ids.itemId);

        if (!item) {
          // Nao encontrar no catalogo de afiliados NAO comprova falta de estoque.
          estado = "nao_localizado_na_api";
        } else {
          const normalizado = pick({
            ...item,
            id: registro.id
          }, "Shopee");

          if (normalizado) {
            estado = "oferta_encontrada";
            oferta = {
              ...normalizado,
              categoria: registro.dados?.categoria || normalizado.categoria
            };
          } else {
            // A oferta apareceu na API, mas nao passou no filtro editorial.
            estado = "fora_dos_criterios";
          }
        }
      } catch (error) {
        falha = String(error?.message || error).slice(0, 120);
        estado = "erro_api";
      }

      const { registro: proximo, precoAlterado } =
        atualizarRegistro(registro, oferta, estado, instante);

      // Nunca apagar registros. Em conflito, outra escrita prevalece.
      const gravacao = await arquivo.setJSON(key, proximo, {
        onlyIfMatch: etag
      });

      if (!gravacao.modified) {
        resumo.conflitos++;
        return;
      }

      if (estado === "oferta_encontrada") {
        resumo.encontrados++;
        if (precoAlterado) resumo.precosAlterados++;
      } else if (estado === "fora_dos_criterios") {
        resumo.foraDosCriterios++;
      } else if (estado === "nao_localizado_na_api") {
        resumo.naoLocalizados++;
      } else if (estado === "erro_api") {
        resumo.errosAPI++;
        console.warn("Consulta individual sem sucesso:", registro.id, falha);
      } else {
        resumo.inconclusivos++;
      }
    }

    for (let i = 0; i < fila.length; i += PARALELISMO) {
      const lote = fila.slice(i, i + PARALELISMO);
      const resultados = await Promise.allSettled(lote.map(verificar));
      for (let j = 0; j < resultados.length; j++) {
        if (resultados[j].status === "rejected") {
          resumo.errosAPI++;
          console.error("Falha ao gravar:", lote[j].registro.id,
            String(resultados[j].reason?.message || resultados[j].reason).slice(0, 100));
        }
      }
    }

    console.log("RESUMO:", JSON.stringify(resumo));

    // Esta funcao atualiza o ARQUIVO PERMANENTE, nao a vitrine.
    return new Response("Verificacao individual concluida", { status: 200 });
  } catch (error) {
    console.error("Falha na verificacao individual:",
      String(error?.message || error).slice(0, 120));
    return new Response("Falha ao verificar arquivo", { status: 500 });
  }
}

// Netlify usa UTC. Rodadas as 05:20 e 17:20 UTC.
// No horario de Brasilia: 02:20 e 14:20.
export const config = {
  schedule: "20 5,17 * * *"
};
