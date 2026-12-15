import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";

// Contador anonimo de saidas para lojas parceiras.
// Nao recebe nome, email, endereco IP, cookies nem URL de afiliado.
const ORIGENS = new Set(["Shopee", "Awin"]);
const POSICOES = new Set(["cartao", "detalhes"]);
const TIPOS = new Set(["comprar", "consultar_preco"]);

function resposta(texto, status) {
  return new Response(texto, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function validar(dados) {
  const id = String(dados?.id ?? "").trim();
  const origem = String(dados?.origem ?? "").trim();
  const posicao = String(dados?.posicao ?? "").trim();
  const tipo = String(dados?.tipo ?? "").trim();

  if (
    !/^[a-zA-Z0-9_-]{1,110}$/.test(id) ||
    !ORIGENS.has(origem) ||
    !POSICOES.has(posicao) ||
    !TIPOS.has(tipo)
  ) return null;

  return { id, origem, posicao, tipo };
}

export default async function handler(request) {
  if (request.method !== "POST") {
    return resposta("Metodo nao permitido", 405);
  }

  try {
    const corpo = await request.text();
    if (corpo.length > 512) return resposta("Requisicao grande demais", 413);
    let dados;
    try {
      dados = validar(JSON.parse(corpo));
    } catch {
      return resposta("JSON invalido", 400);
    }
    if (!dados) return resposta("Dados invalidos", 400);

    const dia = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date());
    const hash = createHash("sha256")
      .update(dados.origem + "|" + dados.id)
      .digest("hex").slice(0, 32);
    const chave = `cliques/${dia}/${hash}`;
    const loja = getStore("achalume-metricas");

    // ETag impede perder contagens por gravacoes simultaneas.
    for (let tentativa = 0; tentativa < 6; tentativa++) {
      const anterior = await loja.getWithMetadata(chave, {
        type: "json", consistency: "strong"
      });
      const registro = anterior?.data || {
        dia, id: dados.id, origem: dados.origem,
        total: 0, comprar: 0, consultar_preco: 0,
        cartao: 0, detalhes: 0
      };
      const atualizado = {
        ...registro,
        total: Number(registro.total || 0) + 1,
        [dados.tipo]: Number(registro[dados.tipo] || 0) + 1,
        [dados.posicao]: Number(registro[dados.posicao] || 0) + 1
      };
      const result = await loja.setJSON(chave, atualizado, anterior
        ? { onlyIfMatch: anterior.etag }
        : { onlyIfNew: true });
      if (result.modified) return resposta("Registrado", 202);
    }

    return resposta("Contagem temporariamente indisponivel", 503);
  } catch (error) {
    console.warn("Falha ao contabilizar clique:",
      String(error?.message || error).slice(0, 100));
    return resposta("Contagem indisponivel", 503);
  }
}

export const config = { path: "/api/clique" };
