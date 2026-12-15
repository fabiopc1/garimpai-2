
import { getStore } from "@netlify/blobs";

const MAX_REGISTROS_LIDOS = 2000;
const MAX_PRODUTOS_PUBLICOS = 500;

function urlSegura(valor) {
  try {
    const url = new URL(String(valor || ""));
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function produtoDoArquivo(registro) {
  const p = registro?.dados;
  if (!p || !registro?.id || !registro?.origem) return null;
  // Nao exibir fornecedores sem checkout nem fichas internas.
  if (!["Shopee", "Awin"].includes(registro.origem)) return null;
  if (!String(p.nome || "").trim() || !urlSegura(p.link)) return null;

  const coletadoEm = Date.parse(registro.precoColetadoEm || "");
  if (!Number.isFinite(coletadoEm) || coletadoEm > Date.now() + 60_000) return null;

  return {
    id: String(registro.id),
    origem: String(registro.origem),
    nome: String(p.nome),
    categoria: String(p.categoria || "Casa"),
    imagem: urlSegura(p.imagem),
    link: urlSegura(p.link),
    loja: p.loja || null,
    nota: p.nota ?? null,
    vendas: p.vendas ?? null,
    score: Number(p.score) || 0,
    preco: registro.ultimoPrecoInformado,
    descontoInformado: p.descontoInformado ?? null,
    atualizado: registro.precoColetadoEm,
    estadoArquivo: registro.verificacaoShopee?.estado || "nao_verificado_individualmente",
    verificadoEm: registro.verificacaoShopee?.consultadoEm || null
  };
}

export default async function handler() {
  try {
    const arquivo = getStore("achalume-produtos");
    const destino = getStore("garimpai-catalogo");
    let cursor;
    let lidos = 0;
    let erros = 0;
    const fichas = [];

    do {
      const pagina = await arquivo.list({
        prefix: "produto/",
        ...(cursor ? { cursor } : {})
      });
      const keys = (pagina.blobs || []).map(x => x.key);
      for (let i = 0; i < keys.length && lidos < MAX_REGISTROS_LIDOS; i += 20) {
        const lote = keys.slice(i, i + Math.min(20, MAX_REGISTROS_LIDOS - lidos));
        const resultados = await Promise.allSettled(lote.map(key =>
          arquivo.get(key, { type: "json", consistency: "strong" })
        ));
        lidos += resultados.length;
        for (const res of resultados) {
          if (res.status !== "fulfilled") {
            erros++;
            continue;
          }
          const ficha = produtoDoArquivo(res.value);
          if (ficha) fichas.push(ficha);
        }
      }
      cursor = pagina.cursor || null;
    } while (cursor && lidos < MAX_REGISTROS_LIDOS);

    // Leitura parcial: nao substituir o indice publico por dados incompletos.
    if (erros) {
      console.error("Arquivo incompleto:", erros);
      return new Response("Indice anterior preservado", { status: 503 });
    }
    if (lidos && !fichas.length) {
      console.warn("Nenhuma ficha publica valida. Indice anterior preservado");
      return new Response("Sem fichas validas", { status: 200 });
    }

    const porId = new Map();
    for (const p of fichas) {
      const id = p.origem + "|" + p.id;
      const antes = porId.get(id);
      if (!antes || Date.parse(p.atualizado) > Date.parse(antes.atualizado)) {
        porId.set(id, p);
      }
    }

    const products = [...porId.values()]
      .sort((a,b) => Date.parse(b.atualizado) - Date.parse(a.atualizado))
      .slice(0, MAX_PRODUTOS_PUBLICOS);

    await destino.setJSON("arquivo-vitrine", {
      products,
      generatedAt: new Date().toISOString(),
      scanned: lidos,
      totalEligible: porId.size
    });

    console.log("ACHALUME ARQUIVO PUBLICO:", JSON.stringify({
      lidos, publicos: products.length, totalElegiveis: porId.size,
      erros, chamadasOpenAI: 0
    }));
    return new Response("Indice do arquivo atualizado", { status: 200 });
  } catch (error) {
    console.error("Falha ao publicar arquivo:",
      String(error?.message || error).slice(0, 160));
    return new Response("Falha no indice", { status: 500 });
  }
}

// O sincronizador roda a cada 6 horas em UTC (minuto 00).
// O arquivador grava os produtos no minuto 15. Publica o indice
// no minuto 30, depois da gravacao, para que as novas ofertas
// entrem na vitrine sem esperar a rodada do dia seguinte.
// O verificador individual preserva sua agenda independente.
export const config = { schedule: "30 */6 * * *" };
