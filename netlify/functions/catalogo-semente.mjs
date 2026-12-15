
import { createHash } from "node:crypto";
import { getStore } from "@netlify/blobs";

const ORIGEM = "garimpai-catalogo";
const DESTINO = "achalume-produtos";

function chaveDoProduto(produto) {
  const identidade =
    `${String(produto.origem).trim()}|` +
    String(produto.id).trim();

  const hash = createHash("sha256")
    .update(identidade)
    .digest("hex");

  return `produto/${hash}`;
}

export default async function handler() {
  console.log(
    "ACHALUME: CRIACAO DO ARQUIVO INDIVIDUAL"
  );

  try {
    // Le o catalogo que ja esta publicado.
    const atual = await getStore(ORIGEM).get(
      "atual",
      {
        type: "json",
        consistency: "strong"
      }
    );

    const produtos = Array.isArray(atual?.products)
      ? atual.products
      : [];

    if (!produtos.length) {
      console.log(
        "Nenhum produto. Nenhuma alteracao."
      );

      return new Response(
        "Catalogo vazio",
        { status: 200 }
      );
    }

    // Armazenamento separado do catalogo publico.
    const arquivo = getStore(DESTINO);

    let criados = 0;
    let existentes = 0;
    let ignorados = 0;

    const unicos = new Set();

    for (const p of produtos) {
      const id = String(p?.id ?? "").trim();
      const origem = String(
        p?.origem ?? ""
      ).trim();

      const preco = Number(p?.preco);

      const coletadoEm = String(
        p?.atualizado ?? ""
      );

      // Nao arquiva dados incompletos.
      if (
        !id ||
        !origem ||
        !String(p?.nome ?? "").trim() ||
        !Number.isFinite(preco) ||
        preco <= 0 ||
        !Number.isFinite(
          Date.parse(coletadoEm)
        )
      ) {
        ignorados++;

        console.warn(
          "Produto ignorado:",
          id
        );

        continue;
      }

      const chave = chaveDoProduto(p);

      if (unicos.has(chave)) {
        ignorados++;
        continue;
      }

      unicos.add(chave);

      // Primeiro registro historico do produto.
      const registro = {
        id,
        origem,
        dados: p,

        primeiraColetaEm: coletadoEm,

        ultimoPrecoInformado: preco,

        precoColetadoEm: coletadoEm,

        historicoPrecos: [
          {
            valor: preco,
            coletadoEm
          }
        ],

        criadoNoArquivoEm:
          new Date().toISOString(),

        // Guardar nao significa verificar
        // que a oferta ainda esta disponivel.
        disponibilidadeConfirmada: false
      };

      // Cria apenas se ainda nao existir.
      // Nao sobrescreve registros antigos.
      const gravacao = await arquivo.set(
        chave,
        JSON.stringify(registro),
        { onlyIfNew: true }
      );

      if (gravacao.modified) {
        criados++;
      } else {
        existentes++;
      }
    }

    console.log(
      "RESUMO:",
      JSON.stringify({
        catalogoOriginal: produtos.length,
        criados,
        existentes,
        ignorados,
        catalogoPublicadoAlterado: false,
        chamadasOpenAI: 0
      })
    );

    return new Response(
      "Arquivo individual concluido",
      { status: 200 }
    );

  } catch (erro) {
    console.error(
      "FALHA:",
      String(erro?.message ?? erro)
    );

    return new Response(
      "Falha ao criar arquivo",
      { status: 500 }
    );
  }
}

// Agendamento temporario para permitir
// execucao manual no painel Netlify.
export const config = {
  schedule: "0 0 1 1 *"
};
