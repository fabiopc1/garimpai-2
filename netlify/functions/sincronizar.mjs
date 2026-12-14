
import { getStore } from "@netlify/blobs";
import { downloadAwin } from "./awin.mjs";
import { updateHistory } from "./ranking.mjs";
import {
  downloadSupplierFeed,
  publicCandidates
} from "./fornecedores.mjs";
import { downloadShopee } from "./shopee.mjs";

const MAX_PRODUTOS = 100;
const MAX_IDADE_MS = 36 * 60 * 60 * 1000;

function lista(valor) {
  return Array.isArray(valor) ? valor : [];
}

function quantidade(catalogo) {
  return lista(catalogo?.products).length;
}

function idadeValida(catalogo, agora) {
  const data = Date.parse(
    catalogo?.updatedAt || ""
  );

  return (
    Number.isFinite(data) &&
    data <= agora &&
    agora - data <= MAX_IDADE_MS
  );
}

function chaveProduto(produto) {
  return [
    String(produto.origem || ""),
    String(produto.id || "")
  ].join("|");
}

function normalizarCandidatos(candidatos) {
  const porId = new Map();

  for (const produto of candidatos) {
    if (!produto?.id || !produto?.origem) {
      continue;
    }

    const chave = chaveProduto(produto);
    const anterior = porId.get(chave);

    if (
      !anterior ||
      Number(produto.score || 0) >
        Number(anterior.score || 0)
    ) {
      porId.set(chave, produto);
    }
  }

  return [...porId.values()]
    .sort(
      (a, b) =>
        Number(b.score || 0) -
        Number(a.score || 0)
    )
    .slice(0, MAX_PRODUTOS);
}

export default async () => {
  const inicio = Date.now();
  const now = new Date(inicio);

  const awinURL = process.env.AWIN_FEED_URL;
  const supplierURL =
    process.env.SUPPLIER_FEED_URL;

  const shopeeConfigured = Boolean(
    process.env.SHOPEE_APP_ID &&
    process.env.SHOPEE_APP_SECRET
  );

  if (
    !awinURL &&
    !supplierURL &&
    !shopeeConfigured
  ) {
    return new Response(
      "Nenhuma fonte configurada",
      { status: 200 }
    );
  }

  const store = getStore(
    "garimpai-catalogo"
  );

  try {
    const anterior = await store.get(
      "atual",
      { type: "json" }
    );

    const anteriorValido = idadeValida(
      anterior,
      inicio
    );

    const anteriores = anteriorValido
      ? quantidade(anterior)
      : 0;

    console.log(
      `Achalume: catalogo anterior com ` +
      `${anteriores} produtos validos`
    );

    let recebidos = 0;

    const candidatos = [];
    const sources = [];
    const warnings = [];

    let coletaParcial = false;

    // SHOPEE
    if (shopeeConfigured) {
      try {
        const data = await downloadShopee();

        recebidos += data.received || 0;

        candidatos.push(
          ...lista(data.candidates)
        );

        warnings.push(
          ...lista(data.warnings)
        );

        if (lista(data.warnings).length) {
          coletaParcial = true;
        }

        sources.push({
          nome: "Shopee",
          recebidos: data.received || 0,
          elegiveis: lista(
            data.candidates
          ).length
        });

      } catch (error) {
        coletaParcial = true;

        console.error(
          "Shopee:",
          error.message
        );

        warnings.push(
          "Falha na fonte Shopee"
        );
      }
    }

    // AWIN
    if (awinURL) {
      try {
        const data = await downloadAwin(
          awinURL
        );

        recebidos += data.received || 0;

        candidatos.push(
          ...lista(data.candidates)
        );

        sources.push({
          nome: "Awin",
          recebidos: data.received || 0,
          elegiveis: lista(
            data.candidates
          ).length
        });

      } catch (error) {
        coletaParcial = true;

        console.error(
          "Awin:",
          error.message
        );

        warnings.push(
          "Falha na fonte Awin"
        );
      }
    }

    // FORNECEDORES
    if (supplierURL) {
      try {
        const data = await downloadSupplierFeed(
          supplierURL,
          process.env.SUPPLIER_FEED_HOSTS || ""
        );

        const elegiveis = publicCandidates(
          data.qualified,
          now
        );

        recebidos += data.received || 0;
        candidatos.push(...elegiveis);

        sources.push({
          nome: "Fornecedores em avaliacao",
          recebidos: data.received || 0,
          elegiveis: elegiveis.length
        });

      } catch (error) {
        coletaParcial = true;

        console.error(
          "Fornecedores:",
          error.message
        );

        warnings.push(
          "Falha na fonte de fornecedores"
        );
      }
    }

    const ranked = normalizarCandidatos(
      candidatos
    );

    console.log(
      `Achalume: ${recebidos} recebidos; ` +
      `${ranked.length} elegiveis; ` +
      `coletaParcial=${coletaParcial}`
    );

    // Nenhum resultado nao apaga
    // automaticamente os produtos existentes.
    if (!ranked.length) {
      console.warn(
        "Nenhum produto elegivel. " +
        "Catalogo anterior preservado."
      );

      return new Response(
        "Coleta sem elegiveis; " +
        "catalogo anterior preservado",
        { status: 200 }
      );
    }

    // Protecao contra perda de produtos:
    // se houve falhas nas fontes e a nova
    // lista ficou menor, nao substitui
    // a lista anterior.
    if (
      anteriorValido &&
      coletaParcial &&
      ranked.length < anteriores
    ) {
      console.warn(
        "PUBLICACAO CANCELADA: " +
        `coleta parcial com ${ranked.length} ` +
        `produtos contra ${anteriores} anteriores.`
      );

      return new Response(
        "Coleta parcial: " +
        "catalogo anterior preservado",
        { status: 200 }
      );
    }

    // Releitura de seguranca:
    // evita sobrescrever uma publicacao
    // que ja estava concluida antes
    // desta verificacao.
    const maisRecente = await store.get(
      "atual",
      { type: "json" }
    );

    const dataRecente = Date.parse(
      maisRecente?.updatedAt || ""
    );

    if (
      Number.isFinite(dataRecente) &&
      dataRecente > inicio
    ) {
      console.warn(
        "Outra sincronizacao publicou " +
        "dados mais recentes. " +
        "Esta execucao foi descartada."
      );

      return new Response(
        "Sincronizacao mais recente detectada",
        { status: 200 }
      );
    }

    // Se outra execucao publicou um
    // catalogo maior durante nossa coleta,
    // nao permitir uma reducao parcial.
    const recenteValido = idadeValida(
      maisRecente,
      Date.now()
    );

    if (
      recenteValido &&
      coletaParcial &&
      ranked.length < quantidade(
        maisRecente
      )
    ) {
      console.warn(
        "Publicacao parcial cancelada " +
        "apos releitura do catalogo."
      );

      return new Response(
        "Catalogo mais completo preservado",
        { status: 200 }
      );
    }

    // Atualiza historico apenas quando
    // a nova coleta sera publicada.
    const history =
      (await store.get(
        "historico",
        { type: "json" }
      )) || {};

    const updatedHistory = updateHistory(
      history,
      ranked,
      new Date()
    );

    await store.setJSON(
      "historico",
      updatedHistory
    );

    // A data abaixo representa a coleta
    // atual, nao uma renovacao ficticia
    // de precos antigos.
    await store.setJSON("atual", {
      products: ranked,
      updatedAt: new Date().toISOString(),
      sources,
      warnings,
      configured: true
    });

    console.log(
      `ACHALUME PUBLICADO: ` +
      `${ranked.length} produtos; ` +
      `${recebidos} recebidos`
    );

    return new Response(
      `Atualizado: ${ranked.length} produtos`,
      { status: 200 }
    );

  } catch (error) {
    console.error(
      "Falha na sincronizacao:",
      String(error.message).slice(0, 160)
    );

    return new Response(
      "Erro na sincronizacao",
      { status: 500 }
    );
  }
};

export const config = {
  schedule: "0 */6 * * *"
};
