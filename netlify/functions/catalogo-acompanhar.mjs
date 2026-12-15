
import { createHash } from "node:crypto";
import { getStore } from "@netlify/blobs";

const JANELA_COLETA_MS = 45 * 60 * 1000;
const LIMITE_HISTORICO = 180;

function chaveDoProduto(produto) {
  const identidade =
    `${String(produto.origem).trim()}|` +
    String(produto.id).trim();

  return "produto/" + createHash("sha256")
    .update(identidade)
    .digest("hex");
}

function centavos(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero <= 0) {
    return null;
  }
  return Math.round(numero * 100);
}

function dataDoProduto(produto) {
  const instante = Date.parse(
    produto?.atualizado ?? ""
  );

  return Number.isFinite(instante)
    ? instante
    : null;
}

async function registrarProduto(arquivo, produto) {
  const precoEmCentavos = centavos(
    produto?.preco
  );

  const coletadoEm = dataDoProduto(produto);

  if (
    !String(produto?.id ?? "").trim() ||
    !String(produto?.origem ?? "").trim() ||
    !String(produto?.nome ?? "").trim() ||
    precoEmCentavos === null ||
    coletadoEm === null
  ) {
    return "ignorado";
  }

  const chave = chaveDoProduto(produto);

  for (let tentativa = 1; tentativa <= 4; tentativa++) {
    const existente = await arquivo.getWithMetadata(
      chave,
      {
        type: "json",
        consistency: "strong"
      }
    );

    // Produto novo: cria registro individual.
    if (!existente) {
      const registro = {
        id: String(produto.id),
        origem: String(produto.origem),
        dados: produto,
        primeiraColetaEm: produto.atualizado,
        ultimoPrecoInformado:
          precoEmCentavos / 100,
        precoColetadoEm: produto.atualizado,

        historicoPrecos: [{
          valor: precoEmCentavos / 100,
          coletadoEm: produto.atualizado
        }],

        criadoNoArquivoEm:
          new Date().toISOString(),

        disponibilidadeConfirmada: false
      };

      const resultado = await arquivo.setJSON(
        chave,
        registro,
        { onlyIfNew: true }
      );

      if (resultado.modified) {
        return "criado";
      }

      continue;
    }

    const antigo = existente.data;

    if (
      !antigo ||
      String(antigo.id) !== String(produto.id) ||
      String(antigo.origem) !==
        String(produto.origem)
    ) {
      throw new Error(
        "Registro arquivado inconsistente"
      );
    }

    const ultimaColeta = Date.parse(
      antigo.precoColetadoEm ?? ""
    );

    // Evita que uma coleta mais antiga
    // sobrescreva uma observacao recente.
    if (
      Number.isFinite(ultimaColeta) &&
      coletadoEm <= ultimaColeta
    ) {
      return "sem_novidade";
    }

    const houveMudanca =
      centavos(antigo.ultimoPrecoInformado) !==
      precoEmCentavos;

    const historico = Array.isArray(
      antigo.historicoPrecos
    )
      ? [...antigo.historicoPrecos]
      : [];

    // Guarda um novo ponto historico apenas
    // quando o preco muda.
    if (
      houveMudanca ||
      historico.length === 0
    ) {
      historico.push({
        valor: precoEmCentavos / 100,
        coletadoEm: produto.atualizado
      });
    }

    const atualizado = {
      ...antigo,
      dados: produto,
      ultimoPrecoInformado:
        precoEmCentavos / 100,
      precoColetadoEm: produto.atualizado,
      historicoPrecos:
        historico.slice(-LIMITE_HISTORICO)
    };

    // So grava se o registro ainda estiver
    // na versao que acabamos de consultar.
    const resultado = await arquivo.setJSON(
      chave,
      atualizado,
      { onlyIfMatch: existente.etag }
    );

    if (resultado.modified) {
      return houveMudanca
        ? "preco_alterado"
        : "atualizado";
    }
  }

  throw new Error(
    "Conflito de gravacao apos 4 tentativas"
  );
}

export default async function handler() {
  console.log(
    "ACHALUME: ACOMPANHAMENTO DE PRECOS"
  );

  try {
    const catalogo = await getStore(
      "garimpai-catalogo"
    ).get("atual", {
      type: "json",
      consistency: "strong"
    });

    const ultimaPublicacao = Date.parse(
      catalogo?.updatedAt ?? ""
    );

    const agora = Date.now();

    // Nao registra novamente um catalogo
    // antigo como se fosse uma coleta nova.
    if (
      !Number.isFinite(ultimaPublicacao) ||
      ultimaPublicacao > agora + 60000 ||
      agora - ultimaPublicacao >
        JANELA_COLETA_MS
    ) {
      console.log(
        "Sem publicacao recente. Arquivo nao alterado."
      );

      return new Response(
        "Sem catalogo recente",
        { status: 200 }
      );
    }

    const produtos = Array.isArray(
      catalogo.products
    )
      ? catalogo.products
      : [];

    const arquivo = getStore(
      "achalume-produtos"
    );

    const resumo = {
      total: produtos.length,
      criados: 0,
      atualizados: 0,
      precosAlterados: 0,
      semNovidade: 0,
      ignorados: 0,
      erros: 0,
      catalogoPublicadoAlterado: false,
      chamadasOpenAI: 0
    };

    for (const produto of produtos) {
      try {
        const estado = await registrarProduto(
          arquivo,
          produto
        );

        if (estado === "criado") {
          resumo.criados++;
        } else if (estado === "atualizado") {
          resumo.atualizados++;
        } else if (estado === "preco_alterado") {
          resumo.precosAlterados++;
        } else if (estado === "sem_novidade") {
          resumo.semNovidade++;
        } else {
          resumo.ignorados++;
        }

      } catch (error) {
        resumo.erros++;

        console.error(
          "Falha no produto:",
          String(produto?.id),
          error.message
        );
      }
    }

    console.log(
      "RESUMO:",
      JSON.stringify(resumo)
    );

    return new Response(
      "Arquivo atualizado. Confira os logs.",
      { status: resumo.erros ? 500 : 200 }
    );

  } catch (error) {
    console.error(
      "FALHA:",
      error.message
    );

    return new Response(
      "Falha no acompanhamento",
      { status: 500 }
    );
  }
}

// Executa 15 minutos depois do sincronizador.
export const config = {
  schedule: "15 */6 * * *"
};
