import { getStore } from "@netlify/blobs";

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

async function consultarShopee(argumentos, timeoutMs = 15000, limit = LIMITE_CONSULTA_INDIVIDUAL, incluirCategoria = false) {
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
        ${incluirCategoria ? "productCatIds" : ""}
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
  let categoryQueries = 0;
  let generalQueries = 0;
  let newIdsDiscovered = 0;
  const anunciosVistos = new Set();
  const amostrasForaNicho = [];
  const amostrasForaCriterios = [];
  const porCategoria = {};

  function diagnostico(filtrados) {
    rejectedByNiche += filtrados.foraDoNicho;
    rejectedByRules += filtrados.foraDosCriterios;
    for (const nome of filtrados.amostrasForaNicho) {
      if (amostrasForaNicho.length < 6 && !amostrasForaNicho.includes(nome))
        amostrasForaNicho.push(nome);
    }
    for (const nome of filtrados.amostrasForaCriterios) {
      if (amostrasForaCriterios.length < 4 && !amostrasForaCriterios.includes(nome))
        amostrasForaCriterios.push(nome);
    }
    for (const p of filtrados.aprovados) {
      porCategoria[p.categoria] = (porCategoria[p.categoria] || 0) + 1;
    }
  }

  // Nunca adivinhar IDs da Shopee. Cada um vem de productCatIds,
  // presente na resposta real de um anuncio do nosso nicho.
  const store = getStore("garimpai-catalogo");
  const chave = "shopee-categorias-observadas";
  let dadosAnteriores = null;
  try {
    dadosAnteriores = await store.get(chave, { type: "json" });
  } catch (erro) {
    console.warn("Shopee indice de categorias indisponivel:", erro.message);
  }
  const mapa = new Map();
  for (const registro of Array.isArray(dadosAnteriores?.categorias) ? dadosAnteriores.categorias : []) {
    const id = Number(registro?.id);
    const grupo = String(registro?.grupo || "");
    if (!Number.isInteger(id) || id <= 0 || id > 2147483647 ||
        !CATEGORIAS.some(c => c.nome === grupo)) continue;
    mapa.set(grupo + "|" + id, {
      id, grupo, observacoes: Math.max(1, Number(registro.observacoes) || 1),
      ultimaObservacao: registro.ultimaObservacao || null
    });
  }
  let bloqueioAte = Number(dadosAnteriores?.bloqueioAte || 0);
  let alterouIndice = false;
  const rodada = Math.floor(Date.now() / (6 * 60 * 60 * 1000));

  function aprender(idsProdutos) {
    for (const produto of idsProdutos) {
      const grupo = classificarProduto(produto?.productName);
      if (!grupo || !Array.isArray(produto?.productCatIds)) continue;
      const ids = produto.productCatIds
        .map(Number)
        .filter(n => Number.isInteger(n) && n > 0 && n <= 2147483647);
      if (!ids.length) continue;
      // A folha da taxonomia tende a ser mais especifica que a raiz.
      const id = ids[ids.length - 1];
      const chaveLocal = grupo + "|" + id;
      const registro = mapa.get(chaveLocal);
      if (registro) {
        registro.observacoes++;
        registro.ultimaObservacao = new Date().toISOString();
      } else {
        mapa.set(chaveLocal, {
          id, grupo, observacoes: 1,
          ultimaObservacao: new Date().toISOString()
        });
        newIdsDiscovered++;
      }
      alterouIndice = true;
    }
  }

  function receber(produtos, nome) {
    received += produtos.length;
    const filtrados = filtrarProdutos(produtos);
    candidates.push(...filtrados.aprovados);
    diagnostico(filtrados);
    aprender(produtos);

    let distintos = 0;
    for (const p of produtos) {
      const id = String(p?.shopId || "") + "|" + String(p?.itemId || "");
      if (!anunciosVistos.has(id)) distintos++;
      anunciosVistos.add(id);
    }
    console.log(
      "Shopee " + nome + ": " + produtos.length + " recebidos; " +
      filtrados.aprovados.length + " elegiveis; " +
      distintos + " distintos nesta rodada"
    );
    return filtrados.aprovados.length;
  }

  async function executar(nome, argumentos, porCategoria = false) {
    attemptedQueries++;
    if (porCategoria) categoryQueries++;
    else generalQueries++;

    const itens = await consultarShopee(
      argumentos, 15000, LIMITE_DESCOBERTA, true
    );

    // Nao aceitar como "busca filtrada" uma consulta que apenas
    // devolva o catalogo geral ignorando productCatId.
    if (porCategoria && itens.length) {
      const idSolicitado = Number(argumentos.match(/productCatId:\s*(\d+)/)?.[1]);
      const correspondentes = itens.filter(item =>
        Array.isArray(item?.productCatIds) &&
        item.productCatIds.some(id => Number(id) === idSolicitado)
      ).length;
      console.log(
        "Shopee validacao do filtro " + idSolicitado + ": " +
        correspondentes + "/" + itens.length + " na categoria solicitada"
      );
      if (correspondentes === 0) {
        throw new Error("Filtro productCatId nao refletido nos resultados");
      }
    }

    successfulQueries++;
    return receber(itens, nome);
  }

  // Uma consulta geral para aprender e descobrir novos IDs.
  // As demais sao dirigidas por categoria quando ha IDs conhecidos.
  const inicioGeral = rodada % 3 + 1;
  try {
    await executar(
      "amostra de categorias pagina " + inicioGeral,
      "listType: 0, sortType: 2, page: " + inicioGeral + ","
    );
  } catch (error) {
    console.error("Shopee amostra de categorias:", error.message);
    warnings.push("Falha na amostra inicial Shopee");
    // Protecao se productCatIds nao estiver disponivel na conta.
    try {
      attemptedQueries++;
      generalQueries++;
      const itens = await consultarShopee(
        "listType: 0, sortType: 2, page: " + inicioGeral + ",",
        15000, LIMITE_DESCOBERTA, false
      );
      successfulQueries++;
      received += itens.length;
      const filtrados = filtrarProdutos(itens);
      candidates.push(...filtrados.aprovados);
      diagnostico(filtrados);
      console.log("Shopee amostra sem taxonomia: " +
        itens.length + " recebidos, " + filtrados.aprovados.length + " elegiveis");
      // Sem taxonomia, nao insistir com consultas categorizadas.
      bloqueioAte = Date.now() + 24 * 60 * 60 * 1000;
      alterouIndice = true;
    } catch (fallbackError) {
      console.error("Shopee amostra alternativa:", fallbackError.message);
      warnings.push("Falha na amostra alternativa Shopee");
    }
  }

  // Alterna grupos e categorias para nao ficar preso na mesma lista.
  // Evita consultas por IDs que estao apresentando erros de API.
  const usadas = new Set();
  const consultasRestantes = Math.max(0, 6 - attemptedQueries);
  let desabilitarFiltro = Date.now() < bloqueioAte;

  for (let i = 0; i < consultasRestantes; i++) {
    const validas = [...mapa.values()]
      .filter(v => v.observacoes > 0)
      .sort((a, b) =>
        a.grupo.localeCompare(b.grupo) ||
        b.observacoes - a.observacoes ||
        a.id - b.id
      );
    const grupos = [...new Set(validas.map(x => x.grupo))];
    const grupo = grupos.length
      ? grupos[(rodada + i) % grupos.length]
      : null;
    const doGrupo = validas.filter(x => x.grupo === grupo);
    const escolhido = doGrupo.length
      ? doGrupo[(Math.floor(rodada / 3) + i) % doGrupo.length]
      : null;

    // Uma pagina 1-3 por ID; evita pedir exatamente a mesma consulta
    // duas vezes na mesma rodada quando ha poucas categorias.
    const pagina = (Math.floor(i / Math.max(1, grupos.length)) % 3) + 1;
    const chaveConsulta = escolhido ? escolhido.id + "|" + pagina : "";
    const usarCategoria = Boolean(
      !desabilitarFiltro && escolhido && !usadas.has(chaveConsulta)
    );

    if (usarCategoria) {
      usadas.add(chaveConsulta);
      try {
        const count = await executar(
          "filtro " + escolhido.grupo + " ID " + escolhido.id +
            " pagina " + pagina,
          "productCatId: " + escolhido.id +
            ", listType: 0, sortType: 2, page: " + pagina + ",",
          true
        );
        if (!count) console.log("Shopee filtro sem aprovados:", escolhido.grupo);
        continue;
      } catch (error) {
        console.error(
          "Shopee filtro " + escolhido.grupo + " ID " + escolhido.id + ":",
          error.message
        );
        warnings.push("Falha na consulta de categoria " + escolhido.grupo);
        // 10000 e transitorio; suspende as consultas direcionadas
        // por 24h em vez de gastar varias chamadas com o mesmo erro.
        bloqueioAte = Date.now() + 24 * 60 * 60 * 1000;
        desabilitarFiltro = true;
        alterouIndice = true;
        continue;
      }
    }

    // Bootstrap apenas quando ainda nao ha IDs confiaveis,
    // ou depois de a API rejeitar temporariamente os filtros.
    const paginaGeral = (rodada % 4) * 5 + i + 1;
    try {
      await executar(
        "descoberta inicial pagina " + paginaGeral,
        "listType: 0, sortType: 2, page: " + paginaGeral + ","
      );
    } catch (error) {
      warnings.push("Falha na descoberta Shopee pagina " + paginaGeral);
      console.error("Shopee descoberta inicial:", error.message);
    }
  }

  if (alterouIndice) {
    try {
      await store.setJSON(chave, {
        categorias: [...mapa.values()].slice(0, 200),
        bloqueioAte, atualizadoEm: new Date().toISOString()
      });
    } catch (error) {
      console.warn("Nao foi possivel salvar categorias Shopee:", error.message);
    }
  }

  if (successfulQueries === 0) {
    throw new Error("Todas as consultas Shopee falharam");
  }

  const unique = [...new Map(
    candidates.map(p => [p.id, p])
  ).values()];

  console.log("Shopee categorias mapeadas:", JSON.stringify({
    grupos: [...new Set([...mapa.values()].map(x => x.grupo))],
    idsAprendidosNestaRodada: newIdsDiscovered,
    totalIdsMapeados: mapa.size,
    consultasPorCategoria: categoryQueries,
    consultasGerais: generalQueries,
    filtroSuspensoAte: bloqueioAte > Date.now()
      ? new Date(bloqueioAte).toISOString() : null
  }));
  console.log(
    "Shopee final: " + received + " recebidos; " +
    rejectedByNiche + " fora do nicho; " +
    rejectedByRules + " fora dos criterios de qualidade; " +
    unique.length + " elegiveis unicos; " +
    successfulQueries + "/" + attemptedQueries + " consultas OK"
  );
  console.log("Shopee diagnostico:", JSON.stringify({
    porCategoria, anunciosDistintosNaColeta: anunciosVistos.size,
    amostrasForaNicho, amostrasForaCriterios
  }));

  return { received, candidates: unique, warnings };
}
