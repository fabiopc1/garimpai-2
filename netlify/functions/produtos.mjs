
import { getStore } from "@netlify/blobs";

const HORA = 60 * 60 * 1000;
const MAX_IDADE_PRECO_MS = 24 * HORA;

const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=30, s-maxage=30"
};

function resposta(dados, status = 200) {
  return new Response(JSON.stringify(dados), {
    status,
    headers
  });
}

function dataValida(valor) {
  const tempo = Date.parse(valor || "");
  return Number.isFinite(tempo) ? tempo : null;
}

function dinheiro(valor) {
  if (typeof valor !== "number") return null;
  if (!Number.isFinite(valor) || valor <= 0) return null;

  return Math.round(valor * 100) / 100;
}

function aplicarPromocao(produto, promocao, agora) {
  if (!promocao || typeof promocao !== "object") {
    return produto;
  }

  // A promocao precisa corresponder ao produto exato.
  if (String(promocao.id) !== String(produto.id)) {
    return produto;
  }

  const precoAtual = dinheiro(Number(produto.preco));
  const precoBase = dinheiro(promocao.precoBase);
  const precoPix = dinheiro(promocao.precoPix);

  if (
    precoAtual === null ||
    precoBase === null ||
    precoPix === null
  ) {
    return produto;
  }

  // Se o preco da Shopee mudou, precisamos
  // conferir novamente a promocao.
  if (Math.abs(precoAtual - precoBase) > 0.01) {
    return produto;
  }

  if (precoPix >= precoAtual) {
    return produto;
  }

  const verificadoEm = dataValida(
    promocao.verificadoEm
  );

  const validoAte = dataValida(
    promocao.validoAte
  );

  // Nao aceita promocao sem datas validas.
  if (
    verificadoEm === null ||
    validoAte === null ||
    verificadoEm > agora ||
    validoAte <= agora
  ) {
    return produto;
  }

  // Precos promocionais precisam ter sido
  // verificados nas ultimas 6 horas.
  if (agora - verificadoEm > 6 * HORA) {
    return produto;
  }

  if (promocao.verificado !== true) {
    return produto;
  }

  const fontesAceitas = [
    "verificacao-manual",
    "integracao-autorizada"
  ];

  if (!fontesAceitas.includes(promocao.fonte)) {
    return produto;
  }

  const condicao = String(
    promocao.condicao || ""
  ).trim();

  if (!condicao || condicao.length > 200) {
    return produto;
  }

  return {
    ...produto,

    // Mantemos o preco normal recebido
    // da Shopee em produto.preco.
    precoPix,

    precoPixVerificado: true,
    precoPixCondicao: condicao,
    precoPixVerificadoEm:
      promocao.verificadoEm,
    precoPixValidoAte:
      promocao.validoAte,

    economiaCupom: Math.round(
      (precoAtual - precoPix) * 100
    ) / 100
  };
}


// Para produtos do arquivo, um preco antigo nao se torna atual
// apenas porque o indice publico foi reconstruido.
function prepararArquivado(produto, agora) {
  const coletado = dataValida(produto?.atualizado);
  const recente = coletado !== null &&
    coletado <= agora + 60_000 &&
    agora - coletado <= MAX_IDADE_PRECO_MS;
  const ativo = !["nao_localizado_na_api", "fora_dos_criterios"]
    .includes(produto?.estadoArquivo);
  const precoValido = dinheiro(Number(produto?.preco)) !== null;
  const comPreco = recente && ativo && precoValido;

  return {
    ...produto,
    preco: comPreco ? Number(produto.preco) : null,
    descontoInformado: comPreco ? produto.descontoInformado : null,
    // Distingue um cadastro arquivado de uma oferta recente.
    precoAConsultar: !comPreco
  };
}

function chaveProduto(produto) {
  return String(produto.origem || "") + "|" + String(produto.id || "");
}
export default async function handler() {
  const empty = {
    products: [],
    sources: [],
    warnings: [],
    configured: Boolean(
      process.env.SHOPEE_APP_ID ||
      process.env.AWIN_FEED_URL ||
      process.env.SUPPLIER_FEED_URL
    ),
    updatedAt: null
  };

  try {
    const store = getStore("garimpai-catalogo");
    const agora = Date.now();
    let saved = null;
    let indice = null;

    try {
      saved = await store.get("atual", { type: "json" });
    } catch (error) {
      console.warn("Catalogo da ultima coleta indisponivel:", error.message);
    }

    try {
      indice = await store.get("arquivo-vitrine", { type: "json" });
    } catch (error) {
      console.warn("Indice arquivado indisponivel:", error.message);
    }

    const dataAtual = dataValida(saved?.updatedAt);
    const atualValido = dataAtual !== null &&
      dataAtual <= agora &&
      agora - dataAtual <= 36 * HORA;

    const vivos = atualValido && Array.isArray(saved?.products)
      ? saved.products.filter(produto => {
          const observado = dataValida(produto?.atualizado);
          return observado !== null &&
            observado <= agora + 60_000 &&
            agora - observado <= MAX_IDADE_PRECO_MS;
        })
      : [];

    const dataIndice = dataValida(indice?.generatedAt);
    const indiceValido = dataIndice !== null &&
      dataIndice <= agora + 60_000 &&
      agora - dataIndice <= 36 * HORA;

    const arquivados = indiceValido && Array.isArray(indice?.products)
      ? indice.products.map(p => prepararArquivado(p, agora))
      : [];

    // O arquivo conserva produtos, mas uma coleta nova do mesmo
    // anuncio tem prioridade. Nunca somar fichas duplicadas.
    const porId = new Map();
    for (const p of arquivados) {
      if (!p?.id || !p?.origem || !p?.nome) continue;
      porId.set(chaveProduto(p), p);
    }
    for (const p of vivos) {
      if (!p?.id || !p?.origem || !p?.nome) continue;
      porId.set(chaveProduto(p), { ...p, precoAConsultar: false });
    }

    let promocoes = [];
    try {
      const dados = await getStore("garimpai-promocoes").get(
        "ativas", { type: "json" }
      );
      if (Array.isArray(dados?.promocoes)) promocoes = dados.promocoes;
    } catch (error) {
      console.warn("Promocoes indisponiveis:", error.message);
    }

    const porPromocao = new Map();
    for (const promo of promocoes) {
      if (promo?.id) porPromocao.set(String(promo.id), promo);
    }

    const atualizados = [...porId.values()]
      .map(p => p.precoAConsultar
        ? p
        : aplicarPromocao(p, porPromocao.get(String(p.id)), agora))
      .sort((a,b) => {
        const aTemPreco = dinheiro(Number(a.preco)) !== null;
        const bTemPreco = dinheiro(Number(b.preco)) !== null;
        if (aTemPreco !== bTemPreco) return bTemPreco ? 1 : -1;
        return Number(b.score || 0) - Number(a.score || 0);
      })
      .slice(0, 500);

    return resposta({
      ...empty,
      ...(atualValido ? saved : {}),
      products: atualizados,
      totalArquivo: arquivados.length,
      updatedAt: atualValido
        ? saved.updatedAt
        : (indiceValido ? indice.generatedAt : null)
    });

  } catch (error) {
    console.error("Falha ao ler catalogo:",
      String(error?.message || error).slice(0, 160));
    return resposta({
      ...empty,
      warnings: ["Falha ao consultar armazenamento."]
    }, 503);
  }
}
export const config = {
  path: "/api/produtos"
};
