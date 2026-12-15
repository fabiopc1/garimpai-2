import { getStore } from "@netlify/blobs";

// Relatorio operacional em logs internos do Netlify; sem endpoint publico.
const MAX_LIDOS = 2500;

function diaSaoPaulo() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
}

function ultimosDias(dia, quantos = 7) {
  const base = Date.parse(dia + "T12:00:00Z");
  return new Set(Array.from({ length: quantos }, (_, i) =>
    new Date(base - i * 86400000).toISOString().slice(0, 10)));
}

export default async function handler() {
  try {
    const loja = getStore("achalume-metricas");
    const hoje = diaSaoPaulo();
    const datas = ultimosDias(hoje);
    let cursor;
    const itens = [];
    let examinados = 0;

    // Listagem paginada, filtrada por datas recentes.
    do {
      const page = await loja.list({
        prefix: "cliques/",
        ...(cursor ? { cursor } : {})
      });
      const keys = (page.blobs || []).map(b => b.key)
        .filter(key => datas.has(key.split("/")[1]));
      for (let i = 0; i < keys.length && examinados < MAX_LIDOS; i += 20) {
        const batch = keys.slice(i, i + Math.min(20, MAX_LIDOS - examinados));
        const results = await Promise.allSettled(batch.map(key =>
          loja.get(key, { type: "json", consistency: "strong" })));
        examinados += batch.length;
        for (const r of results) {
          if (r.status === "fulfilled" && r.value) {
            itens.push(r.value);
          } else if (r.status === "rejected") {
            throw r.reason;
          }
        }
      }
      cursor = page.cursor || null;
    } while (cursor && examinados < MAX_LIDOS);

    const total = itens.reduce((n, x) => n + Number(x.total || 0), 0);
    const hojeTotal = itens.filter(x => x.dia === hoje)
      .reduce((n, x) => n + Number(x.total || 0), 0);
    const compras = itens.reduce((n, x) => n + Number(x.comprar || 0), 0);
    const consultas = itens.reduce((n, x) => n + Number(x.consultar_preco || 0), 0);
    const cartao = itens.reduce((n, x) => n + Number(x.cartao || 0), 0);
    const detalhes = itens.reduce((n, x) => n + Number(x.detalhes || 0), 0);

    const porProduto = new Map();
    for (const item of itens) {
      const key = String(item.origem || "") + "|" + String(item.id || "");
      const prev = porProduto.get(key) || {
        origem: item.origem, id: item.id,
        cliques: 0, comprar: 0, consultarPreco: 0
      };
      prev.cliques += Number(item.total || 0);
      prev.comprar += Number(item.comprar || 0);
      prev.consultarPreco += Number(item.consultar_preco || 0);
      porProduto.set(key, prev);
    }

    // Usa o indice da vitrine apenas para mostrar o nome nos logs.
    try {
      const index = await getStore("garimpai-catalogo")
        .get("arquivo-vitrine", { type: "json" });
      const titles = new Map((index?.products || [])
        .map(p => [p.origem + "|" + p.id, String(p.nome || "").slice(0, 90)]));
      for (const [key, val] of porProduto) {
        val.nome = titles.get(key) || "(sem nome no indice)";
      }
    } catch (error) {
      console.warn("Nomes dos produtos indisponiveis:", error.message);
    }

    console.log("ACHALUME RELATORIO DE CLIQUES:", JSON.stringify({
      data: hoje, periodoDias: 7,
      totalCliques7Dias: total,
      cliquesHoje: hojeTotal,
      cliquesNoBotaoComprar7Dias: compras,
      consultasPreco7Dias: consultas,
      origemClique: { cartao, detalhes },
      produtosComCliques: porProduto.size,
      top5: [...porProduto.values()]
        .sort((a, b) => b.cliques - a.cliques)
        .slice(0, 5),
      registrosExaminados: examinados,
      parcial: Boolean(cursor),
      medeVendasConcluidas: false,
      chamadasOpenAI: 0
    }));

    return new Response("Relatorio publicado nos logs", { status: 200 });
  } catch (error) {
    console.error("Falha no relatorio de cliques:",
      String(error?.message || error).slice(0, 120));
    return new Response("Relatorio indisponivel", { status: 500 });
  }
}

// 16h no horario de Brasilia.
export const config = { schedule: "0 19 * * *" };
