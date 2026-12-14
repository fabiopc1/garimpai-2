
import { getStore } from "@netlify/blobs";

// Primeira versao das regras conservadoras.
// Estas regras nao substituem a IA.
// Elas identificam apenas produtos claros.

const REGRAS = [
  {
    categoria: "Ferramentas",
    termos: [
      "furadeira",
      "parafusadeira",
      "jogo de ferramentas",
      "kit de ferramentas",
      "martelo",
      "lixadeira",
      "esmerilhadeira",
      "chave de fenda"
    ]
  },
  {
    categoria: "Potes e cozinha",
    termos: [
      "chaleira",
      "utensilios silicone cozinha",
      "utensilios de cozinha",
      "porta temperos",
      "porta tempero",
      "jogo de panelas",
      "panela",
      "frigideira",
      "pote hermetico",
      "potes hermeticos",
      "escorredor de louca"
    ]
  },
  {
    categoria: "Lavanderia",
    termos: [
      "varal de roupas",
      "cesto de roupas",
      "pregador de roupas",
      "maquina de lavar roupas"
    ]
  },
  {
    categoria: "Limpeza",
    termos: [
      "saco de lixo",
      "sacos de lixo",
      "vassoura",
      "rodo de limpeza",
      "desinfetante",
      "detergente",
      "esponja de limpeza"
    ]
  },
  {
    categoria: "Casa inteligente",
    termos: [
      "tomada inteligente",
      "lampada inteligente",
      "fechadura digital",
      "camera de seguranca",
      "sensor de presenca"
    ]
  },
  {
    categoria: "Pintura",
    termos: [
      "tinta acrilica",
      "rolo de pintura",
      "massa corrida",
      "selador de parede"
    ]
  }
];

const EXCLUIR = [
  "creatina",
  "whey protein",
  "suplemento alimentar",
  "fone de ouvido",
  "headphone",
  "smartphone",
  "vestido feminino",
  "maquiagem",
  "perfume"
];

function normalizar(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function contemTermo(texto, termo) {
  const alvo = normalizar(termo);
  return (` ${texto} `).includes(` ${alvo} `);
}

function classificar(nome) {
  const texto = normalizar(nome);

  if (!texto) {
    return {
      estado: "incerto",
      categoria: null,
      motivo: "Titulo vazio"
    };
  }

  if (EXCLUIR.some(t => contemTermo(texto, t))) {
    return {
      estado: "rejeitado",
      categoria: null,
      motivo: "Termo de exclusao identificado"
    };
  }

  const categorias = REGRAS
    .filter(regra =>
      regra.termos.some(termo =>
        contemTermo(texto, termo)
      )
    )
    .map(regra => regra.categoria);

  // Se duas categorias corresponderem, nao
  // escolhemos uma arbitrariamente.
  if (categorias.length !== 1) {
    return {
      estado: "incerto",
      categoria: null,
      motivo: categorias.length
        ? "Possivel conflito entre categorias"
        : "Nenhuma regra segura encontrada"
    };
  }

  return {
    estado: "sugestao",
    categoria: categorias[0],
    motivo: "Correspondencia com regra especifica"
  };
}

export default async function handler() {
  console.log(
    "ACHALUME: DIAGNOSTICO GRATUITO"
  );

  try {
    const store = getStore("garimpai-catalogo");

    const catalogo = await store.get("atual", {
      type: "json"
    });

    const produtos = Array.isArray(catalogo?.products)
      ? catalogo.products
      : [];

    const resultados = produtos
      .slice(0, 30)
      .map(produto => ({
        id: produto.id,
        nome: produto.nome,
        categoriaAtual: produto.categoria,
        ...classificar(produto.nome)
      }));

    const sugestoes = resultados.filter(
      p => p.estado === "sugestao"
    ).length;

    const incertos = resultados.filter(
      p => p.estado === "incerto"
    ).length;

    const rejeitados = resultados.filter(
      p => p.estado === "rejeitado"
    ).length;

    console.log(
      "RESULTADOS:",
      JSON.stringify(resultados, null, 2)
    );

    console.log(
      "RESUMO:",
      JSON.stringify({
        total: resultados.length,
        sugestoes,
        incertos,
        rejeitados,
        chamadasOpenAI: 0,
        catalogoAlterado: false
      })
    );

    return new Response(
      "Diagnostico concluido. Confira os logs.",
      { status: 200 }
    );

  } catch (error) {
    console.error(
      "ERRO:",
      error.message
    );

    return new Response(
      "Falha no diagnostico",
      { status: 500 }
    );
  }
}

// Agendamento temporario apenas para
// disponibilizar Run now no Netlify.
// Removeremos a funcao apos o teste.
export const config = {
  schedule: "0 0 1 1 *"
};
