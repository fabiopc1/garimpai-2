
import { createHash } from "node:crypto";
import { pick } from "./logic.mjs";

const ENDPOINT =
  "https://open-api.affiliate.shopee.com.br/graphql";

const LIMITE_DESCOBERTA = 50;
const LIMITE_CONSULTA_INDIVIDUAL = 20;
const PAGINAS_GERAIS = 5;

// Regras provisórias, antes da integração com IA.
const CATEGORIAS = [
  // Categorias adicionais para cobrir os filtros da vitrine.
  {
    nome: "Pisos e Revestimentos",
    regex: /\b(porcelanato|piso vinilico|piso laminado|piso ceramico|piso antiderrapante|revestimento ceramico|revestimento de parede|revestimentos|rodape|pastilha de vidro|ceramica para piso)\b/
  },
  {
    nome: "Hidráulica e Banheiro",
    regex: /\b(torneira|chuveiro|sifao|ralo|registro hidraulico|valvula de descarga|caixa acoplada|tubo pvc|cano pvc|conexao hidraulica|ducha higienica|assento sanitario|porta papel higienico)\b/
  },
  {
    nome: "Elétrica e Iluminação",
    regex: /\b(disjuntor|fita isolante|cabo eletrico|fio eletrico|extensao eletrica|tomada de parede|interruptor simples|lampada led|refletor led|spot led|plafon|luminaria de teto|soquete e27)\b/
  },
  {
    nome: "Materiais de Construção",
    regex: /\b(parafuso|parafusos|bucha|buchas|argamassa|rejunte|cimento|telha|telhas|bloco de concreto|tijolo|tijolos|perfil metalico|chumbador|ancora quimica)\b/
  },
  {
    nome: "Jardim e Área Externa",
    regex: /\b(jardim|jardinagem|mangueira de jardim|regador|tesoura de poda|vaso para plantas|vaso de planta|substrato para plantas|grama sintetica|pulverizador de jardim)\b/
  },
  {
    nome: "Ferramentas",
    regex: /\b(furadeira|parafusadeira|broca|brocas|alicate|martelo|lixadeira|esmerilhadeira|chave de fenda|chave philips|chave catraca|soquete|serra circular|trena|nivel laser|ferramentas|jogo de chaves)\b/
  },
  {
    nome: "Pintura",
    regex: /\b(tinta acrilica|tinta latex|rolo de pintura|pincel de pintura|bandeja de pintura|massa corrida|selador de parede|fita crepe|impermeabilizante|verniz para madeira)\b/
  },
  {
    nome: "Casa inteligente",
    regex: /\b(camera de seguranca|camera ip|camera wifi|fechadura digital|sensor de presenca|sensor de movimento|tomada inteligente|interruptor inteligente|lampada inteligente|automacao residencial|video porteiro)\b/
  },
  {
    nome: "Lavanderia",
    regex: /\b(lavanderia|varal|cesto de roupa|pregador de roupa|sabao em po|sabao liquido|amaciante|passadeira)\b/
  },
  {
    nome: "Limpeza",
    // "Limpeza" isolada pode ser apenas
    // uma característica de outro produto.
    regex: /\b(saco de lixo|sacos de lixo|lixeira|esponja|vassoura|rodo|desinfetante|detergente|pano de chao|pano multiuso|escova sanitaria|mop|limpador multiuso)\b/
  },
  {
    nome: "Potes e cozinha",
    regex: /\b(pote|potes|marmita|marmitas|panela|panelas|frigideira|talher|talheres|chaleira|cafeteira|liquidificador|air fryer|escorredor de louca|escorredor de pratos|porta tempero|porta temperos|utensilios|utensilio|cozinha|porta mantimento|mantimentos|forma de bolo|assadeira|tupperware|organizador de cozinha)\b/
  },
  {
    nome: "Decoração",
    regex: /\b(almofada|cortina|tapete|quadro decorativo|vaso decorativo|papel de parede|espelho decorativo|luminaria decorativa|pendente decorativo|abajur|decoracao de casa)\b/
  },
  {
    nome: "Utilidades",
    regex: /\b(organizador|organizadora|organizadores|prateleira|estante|sapateira|cabide|caixa organizadora|cesto organizador|torneira|chuveiro|sifao|ralo|registro hidraulico|filtro de agua|suporte de parede|parafuso|bucha|argamassa|rejunte|cimento|jardim|mangueira de jardim|regador|lampada led|refletor led)\b/
  }
];

const EXCLUIR =
  /\b(creatina|whey|suplemento alimentar|pre treino|hipercalorico|vitamina em capsulas|fone de ouvido|headphone|headset|earbuds|airpods|smartphone|iphone|celular|tablet|smartwatch|videogame|console|controle gamer|mouse gamer|teclado gamer|vestido|legging|sutia|calcinha|cueca|camiseta|tenis esportivo|maquina de cortar cabelo|cortador de cabelo|barbeador|maquiagem|batom|perfume|bolsa feminina|relogio de pulso|pecas automotivas|acessorios automotivos|reparo de carros)\b/;

function normalizarTexto(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function classificarProduto(nome) {
  const texto = normalizarTexto(nome);

  if (!texto || EXCLUIR.test(texto)) {
    return null;
  }

  return CATEGORIAS.find(
    categoria => categoria.regex.test(texto)
  )?.nome || null;
}

async function consultarShopee(argumentos, timeoutMs = 15000, limit = LIMITE_CONSULTA_INDIVIDUAL) {
  const appId = process.env.SHOPEE_APP_ID?.trim();
  const secret = process.env.SHOPEE_APP_SECRET?.trim();

  if (!appId || !secret) {
    throw new Error("Credenciais Shopee ausentes");
  }

  const query = `{
    productOfferV2(
      ${argumentos}
      limit: ${limit}
    ) {
      nodes {
        itemId
        shopId
        productName
        imageUrl
        offerLink
        priceMin
        sales
        ratingStar
        commissionRate
        priceDiscountRate
        shopName
      }
    }
  }`;

  const body = JSON.stringify({ query });
  const timestamp = String(
    Math.floor(Date.now() / 1000)
  );

  const signature = createHash("sha256")
    .update(appId + timestamp + body + secret)
    .digest("hex");

  const authorization =
    `SHA256 Credential=${appId}, ` +
    `Timestamp=${timestamp}, ` +
    `Signature=${signature}`;

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authorization
    },
    body,
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (!response.ok) {
    throw new Error(
      `Shopee HTTP ${response.status}`
    );
  }

  const result = await response.json();

  if (result.errors?.length) {
    const code =
      result.errors[0]?.extensions?.code ??
      "desconhecido";

    const message = String(
      result.errors[0]?.message || ""
    ).slice(0, 100);

    throw new Error(
      `Shopee API: ${code}` +
      (message ? ` - ${message}` : "")
    );
  }

  const nodes =
    result.data?.productOfferV2?.nodes;

  if (!Array.isArray(nodes)) {
    throw new Error(
      "Resposta de produtos invalida"
    );
  }

  return nodes;
}

function filtrarProdutos(produtos) {
  const aprovados = [];
  let foraDoNicho = 0;
  let foraDosCriterios = 0;
  const amostrasForaNicho = [];
  const amostrasForaCriterios = [];

  for (const produto of produtos) {
    const categoria = classificarProduto(
      produto.productName
    );

    if (!categoria) {
      foraDoNicho++;
      if (amostrasForaNicho.length < 3) {
        amostrasForaNicho.push(
          String(produto.productName || "").replace(/[\r\n]+/g, " ").slice(0, 85)
        );
      }
      continue;
    }

    const item = pick({
      ...produto,
      id:
        `shopee-${produto.shopId}-` +
        `${produto.itemId}`
    }, "Shopee");

    if (!item) {
      foraDosCriterios++;
      if (amostrasForaCriterios.length < 3) {
        amostrasForaCriterios.push(
          String(produto.productName || "").replace(/[\r\n]+/g, " ").slice(0, 85)
        );
      }
      continue;
    }

    item.categoria = categoria;
    aprovados.push(item);
  }

  return {
    aprovados, foraDoNicho, foraDosCriterios,
    amostrasForaNicho, amostrasForaCriterios
  };
}


// Consulta somente o anuncio registrado, sem depender de paginas gerais.
// Resultado nulo significa que a oferta nao apareceu na API,
// e NAO comprova que o produto esta sem estoque na loja.
export async function consultarOfertaPorId(shopId, itemId) {
  const loja = String(shopId ?? "");
  const item = String(itemId ?? "");

  if (
    !/^[1-9][0-9]{0,18}$/.test(loja) ||
    !/^[1-9][0-9]{0,18}$/.test(item)
  ) {
    throw new Error("Identificadores Shopee invalidos");
  }

  const nodes = await consultarShopee(
    `shopId: ${loja}, itemId: ${item}, page: 1,`,
    6000,
    LIMITE_CONSULTA_INDIVIDUAL
  );

  return nodes.find(p =>
    String(p?.shopId) === loja &&
    String(p?.itemId) === item
  ) || null;
}

export async function downloadShopee() {
  const candidates = [];
  const warnings = [];

  let received = 0;
  let successfulQueries = 0;
  let rejectedByNiche = 0;
  let rejectedByRules = 0;
  let attemptedQueries = 0;
  const anunciosVistos = new Set();
  const amostrasForaNicho = [];
  const amostrasForaCriterios = [];
  const porCategoria = {};

  function diagnostico(filtrados) {
    rejectedByNiche += filtrados.foraDoNicho;
    rejectedByRules += filtrados.foraDosCriterios;
    for (const nome of filtrados.amostrasForaNicho) {
      if (amostrasForaNicho.length < 6 && !amostrasForaNicho.includes(nome)) {
        amostrasForaNicho.push(nome);
      }
    }
    for (const nome of filtrados.amostrasForaCriterios) {
      if (amostrasForaCriterios.length < 4 && !amostrasForaCriterios.includes(nome)) {
        amostrasForaCriterios.push(nome);
      }
    }
    for (const produto of filtrados.aprovados) {
      const categoria = produto.categoria || "Outros";
      porCategoria[categoria] = (porCategoria[categoria] || 0) + 1;
    }
  }

  // Alterna a janela da categoria a cada seis horas.
  const rodada = Math.floor(
    Date.now() / (6 * 60 * 60 * 1000)
  );

  // A consulta por keyword e productCatId retornou erro 10000
  // repetidamente nesta conta. Em vez de insistir, experimenta
  // novas paginas da ordenacao por vendas (sortType 2), cuja
  // primeira pagina ja respondeu corretamente.
  const paginaVendas = (rodada % 5) + 2;

  console.log(`Shopee configuracao: ${LIMITE_DESCOBERTA} itens por pagina na descoberta`);

  const consultas = [
    {
      nome: `mais vendidos pagina ${paginaVendas}`,
      argumentos: `listType: 0, sortType: 2, page: ${paginaVendas},`,
      teste: true
    },
    // Rodizio entre paginas 1-20 em quatro rodadas de 6 horas.
    // Evita reler sempre as mesmas paginas, sem aumentar consultas.
    ...Array.from(
      { length: PAGINAS_GERAIS },
      (_, i) => {
        const pagina = (rodada % 4) * PAGINAS_GERAIS + i + 1;
        return {
          nome: `geral pagina ${pagina}`,
          argumentos:
            `listType: 0, sortType: 1, ` +
            `page: ${pagina},`
        };
      }
    )
  ];

  async function executarAlternativa() {
    try {
      attemptedQueries++;
      // Pagina 1 com sortType 2 ja retornou resultados validos.
      const alternativos = await consultarShopee(
        "listType: 0, sortType: 2, page: 1,", 15000, LIMITE_DESCOBERTA
      );
      successfulQueries++;
      received += alternativos.length;
      for (const p of alternativos) {
        anunciosVistos.add(String(p?.shopId || "") + "|" + String(p?.itemId || ""));
      }
      const filtrados = filtrarProdutos(alternativos);
      candidates.push(...filtrados.aprovados);
      diagnostico(filtrados);
      console.log("Shopee alternativa populares: " +
        `${alternativos.length} recebidos, ` +
        `${filtrados.aprovados.length} elegiveis`);
    } catch (error) {
      console.error("Shopee alternativa populares:", error.message);
      warnings.push("Falha na consulta Shopee: alternativa populares");
    }
  }

  for (const consulta of consultas) {
    try {
      attemptedQueries++;
      const produtos = await consultarShopee(
        consulta.argumentos, 15000, LIMITE_DESCOBERTA
      );

      successfulQueries++;
      received += produtos.length;

      let distintosNovos = 0;
      for (const p of produtos) {
        const identity = String(p?.shopId || "") + "|" + String(p?.itemId || "");
        if (!anunciosVistos.has(identity)) distintosNovos++;
        anunciosVistos.add(identity);
      }

      const filtrados = filtrarProdutos(
        produtos
      );

      candidates.push(
        ...filtrados.aprovados
      );

      diagnostico(filtrados);

      console.log(
        `Shopee ${consulta.nome}: ` +
        `${produtos.length} recebidos, ` +
        `${filtrados.aprovados.length} elegiveis, ` +
        `${distintosNovos} anuncios distintos ainda nao vistos na rodada`
      );

      // A API respondeu, mas a pagina experimental nao trouxe itens adequados.
      // Faz uma unica consulta alternativa para evitar rodada vazia.
      if (consulta.teste &&
          filtrados.aprovados.length === 0) {
        console.warn("Shopee pagina experimental sem elegiveis; consultando populares");
        await executarAlternativa();
      }

    } catch (error) {
      console.error(
        `Shopee ${consulta.nome}:`,
        error.message
      );

      warnings.push(
        `Falha na consulta Shopee: ` +
        consulta.nome
      );

      // Se a pagina experimental falhar, usa os populares
      // como alternativa conhecida (no maximo sete chamadas).
      if (consulta.teste) {
        await executarAlternativa();
      }
    }
  }

  if (successfulQueries === 0) {
    throw new Error(
      "Todas as consultas Shopee falharam"
    );
  }

  const unique = [
    ...new Map(
      candidates.map(produto => [
        produto.id,
        produto
      ])
    ).values()
  ];

  console.log(
    `Shopee final: ${received} recebidos; ` +
    `${rejectedByNiche} fora do nicho; ` +
    `${rejectedByRules} fora dos criterios de qualidade; ` +
    `${unique.length} elegiveis unicos; ` +
    `${successfulQueries}/${attemptedQueries} consultas OK`
  );

  console.log("Shopee diagnostico:", JSON.stringify({
    porCategoria,
    anunciosDistintosNaColeta: anunciosVistos.size,
    amostrasForaNicho,
    amostrasForaCriterios
  }));

  return {
    received,
    candidates: unique,
    warnings
  };
}
