import { getStore } from "@netlify/blobs";

import { createHash } from "node:crypto";
import { pick } from "./logic.mjs";

const ENDPOINT =
  "https://open-api.affiliate.shopee.com.br/graphql";

const LIMITE_DESCOBERTA = 50;
const LIMITE_CONSULTA_INDIVIDUAL = 20;
const MAX_CONSULTAS = 6;
const MAX_PAGINA = 100;
const HORAS = 60 * 60 * 1000;

// IDs da árvore oficial do Seller Center BR fornecidos pelo responsável.
// Prioridade 1: cinco consultas por rodada; prioridade 2: uma.
// Mantém os nomes dos filtros existentes da vitrine.
export const CATEGORIAS_SHOPEE = [
  {"id":101197,"nome":"Materiais de construção","grupo":"Materiais de Construção","prioridade":1},
  {"id":101188,"nome":"Pias e torneiras","grupo":"Hidráulica e Banheiro","prioridade":1},
  {"id":101189,"nome":"Telhados e pisos","grupo":"Pisos e Revestimentos","prioridade":1},
  {"id":100719,"nome":"Iluminação","grupo":"Elétrica e Iluminação","prioridade":1},
  {"id":101190,"nome":"Tintas e revestimentos","grupo":"Pintura","prioridade":1},
  {"id":101800,"nome":"Brocas, chaves de fenda e acessórios","grupo":"Ferramentas","prioridade":1},
  {"id":101220,"nome":"Armazenamento de alimentos","grupo":"Potes e cozinha","prioridade":1},
  {"id":101182,"nome":"Sistemas de irrigação","grupo":"Jardim e Área Externa","prioridade":1},
  {"id":101213,"nome":"Produtos de limpeza","grupo":"Limpeza","prioridade":1},
  {"id":101200,"nome":"Varais e pregadores","grupo":"Lavanderia","prioridade":1},
  {"id":101254,"nome":"Caixas e cestas de armazenamento","grupo":"Utilidades","prioridade":1},
  {"id":101157,"nome":"Papéis de parede e adesivos","grupo":"Decoração","prioridade":1},
  {"id":101799,"nome":"Pregos, parafusos e fechos","grupo":"Materiais de Construção","prioridade":1},
  {"id":101137,"nome":"Chuveiros, chuveirinhos e bidês","grupo":"Hidráulica e Banheiro","prioridade":1},
  {"id":101804,"nome":"Testadores elétricos e multímetros","grupo":"Elétrica e Iluminação","prioridade":1},
  {"id":101808,"nome":"Lixas e lixadeiras","grupo":"Pintura","prioridade":1},
  {"id":101794,"nome":"Caixas de ferramentas","grupo":"Ferramentas","prioridade":1},
  {"id":101216,"nome":"Grelhas e acessórios","grupo":"Potes e cozinha","prioridade":1},
  {"id":101183,"nome":"Ferramentas de jardinagem","grupo":"Jardim e Área Externa","prioridade":1},
  {"id":101201,"nome":"Escovas de limpeza","grupo":"Limpeza","prioridade":1},
  {"id":101812,"nome":"Fragrâncias de tecido","grupo":"Lavanderia","prioridade":1},
  {"id":101249,"nome":"Cofres","grupo":"Utilidades","prioridade":1},
  {"id":101155,"nome":"Cortinas e persianas","grupo":"Decoração","prioridade":1},
  {"id":101167,"nome":"Batentes de porta","grupo":"Materiais de Construção","prioridade":1},
  {"id":101192,"nome":"Bombas de água","grupo":"Hidráulica e Banheiro","prioridade":1},
  {"id":101795,"nome":"Fitas métricas","grupo":"Ferramentas","prioridade":1},
  {"id":101217,"nome":"Assadeiras","grupo":"Potes e cozinha","prioridade":1},
  {"id":101176,"nome":"Plantas artificiais","grupo":"Jardim e Área Externa","prioridade":1},
  {"id":101202,"nome":"Vassouras","grupo":"Limpeza","prioridade":1},
  {"id":101813,"nome":"Amaciantes","grupo":"Lavanderia","prioridade":1},
  {"id":101253,"nome":"Cabides","grupo":"Utilidades","prioridade":1},
  {"id":101163,"nome":"Espelhos","grupo":"Decoração","prioridade":1},
  {"id":101186,"nome":"Adesivos e fitas industriais","grupo":"Materiais de Construção","prioridade":1},
  {"id":101131,"nome":"Vasos e assentos sanitários","grupo":"Hidráulica e Banheiro","prioridade":1},
  {"id":101796,"nome":"Conjuntos de chaves","grupo":"Ferramentas","prioridade":1},
  {"id":101218,"nome":"Frigideiras","grupo":"Potes e cozinha","prioridade":1},
  {"id":101177,"nome":"Decorações de jardim","grupo":"Jardim e Área Externa","prioridade":1},
  {"id":101203,"nome":"Espanadores","grupo":"Limpeza","prioridade":1},
  {"id":101814,"nome":"Detergentes","grupo":"Lavanderia","prioridade":1},
  {"id":101255,"nome":"Sapateiras","grupo":"Utilidades","prioridade":1},
  {"id":101159,"nome":"Capachos","grupo":"Decoração","prioridade":1},
  {"id":101194,"nome":"Escadas","grupo":"Materiais de Construção","prioridade":1},
  {"id":101132,"nome":"Suportes para escovas","grupo":"Hidráulica e Banheiro","prioridade":1},
  {"id":101797,"nome":"Martelos","grupo":"Ferramentas","prioridade":1},
  {"id":101219,"nome":"Panelas","grupo":"Potes e cozinha","prioridade":1},
  {"id":101178,"nome":"Solos e meios de cultivo","grupo":"Jardim e Área Externa","prioridade":1},
  {"id":101204,"nome":"Esfregões","grupo":"Limpeza","prioridade":1},
  {"id":101257,"nome":"Sacos e cestos de roupa","grupo":"Lavanderia","prioridade":1},
  {"id":101256,"nome":"Ganchos","grupo":"Utilidades","prioridade":1},
  {"id":101160,"nome":"Carpetes e tapetes","grupo":"Decoração","prioridade":1},
  {"id":101196,"nome":"Cortinas, toldos e lonas","grupo":"Materiais de Construção","prioridade":1},
  {"id":101133,"nome":"Distribuidores de sabonete","grupo":"Hidráulica e Banheiro","prioridade":1},
  {"id":101798,"nome":"Alicates","grupo":"Ferramentas","prioridade":1},
  {"id":101221,"nome":"Papel filme","grupo":"Potes e cozinha","prioridade":1},
  {"id":101180,"nome":"Sementes e mudas","grupo":"Jardim e Área Externa","prioridade":1},
  {"id":101205,"nome":"Bacias e baldes","grupo":"Limpeza","prioridade":1},
  {"id":101258,"nome":"Organizadores de mesa","grupo":"Utilidades","prioridade":1},
  {"id":101156,"nome":"Molduras e decoração de parede","grupo":"Decoração","prioridade":1},
  {"id":101251,"nome":"Ferragens e fechaduras","grupo":"Materiais de Construção","prioridade":1},
  {"id":101139,"nome":"Cortinas de chuveiro","grupo":"Hidráulica e Banheiro","prioridade":1},
  {"id":101801,"nome":"Serras e esmerilhadeiras","grupo":"Ferramentas","prioridade":1},
  {"id":101222,"nome":"Papel alumínio","grupo":"Potes e cozinha","prioridade":1},
  {"id":101181,"nome":"Vasos e plantadores","grupo":"Jardim e Área Externa","prioridade":1},
  {"id":101206,"nome":"Esponjas","grupo":"Limpeza","prioridade":1},
  {"id":101259,"nome":"Organizadores de guarda-roupas","grupo":"Utilidades","prioridade":1},
  {"id":101161,"nome":"Vasos e vasilhas","grupo":"Decoração","prioridade":1},
  {"id":101140,"nome":"Bancos e cadeiras de banho","grupo":"Hidráulica e Banheiro","prioridade":1},
  {"id":101802,"nome":"Lavadoras de alta pressão","grupo":"Ferramentas","prioridade":1},
  {"id":101223,"nome":"Artigos para chá, café e bar","grupo":"Potes e cozinha","prioridade":1},
  {"id":101185,"nome":"Cortadores de grama","grupo":"Jardim e Área Externa","prioridade":1},
  {"id":101207,"nome":"Lixeiras","grupo":"Limpeza","prioridade":1},
  {"id":101261,"nome":"Porta-papéis","grupo":"Utilidades","prioridade":1},
  {"id":101162,"nome":"Velas e castiçais","grupo":"Decoração","prioridade":1},
  {"id":101141,"nome":"Alças de segurança","grupo":"Hidráulica e Banheiro","prioridade":1},
  {"id":101805,"nome":"Níveis e rodas de medição","grupo":"Ferramentas","prioridade":1},
  {"id":101224,"nome":"Escorredores de louças","grupo":"Potes e cozinha","prioridade":1},
  {"id":101208,"nome":"Sacos plásticos e de lixo","grupo":"Limpeza","prioridade":1},
  {"id":101154,"nome":"Capas para móveis e eletrodomésticos","grupo":"Utilidades","prioridade":1},
  {"id":101129,"nome":"Difusores e queimadores de óleo","grupo":"Decoração","prioridade":1},
  {"id":101806,"nome":"Telêmetros","grupo":"Ferramentas","prioridade":1},
  {"id":101225,"nome":"Aventais e luvas de forno","grupo":"Potes e cozinha","prioridade":1},
  {"id":101209,"nome":"Panos de prato e limpeza","grupo":"Limpeza","prioridade":1},
  {"id":101150,"nome":"Redes mosquiteiras","grupo":"Utilidades","prioridade":1},
  {"id":101166,"nome":"Almofadas","grupo":"Decoração","prioridade":1},
  {"id":101807,"nome":"Compressores de ar","grupo":"Ferramentas","prioridade":1},
  {"id":101226,"nome":"Espátulas e pegadores","grupo":"Potes e cozinha","prioridade":1},
  {"id":101211,"nome":"Toalhas de tecido e papel","grupo":"Limpeza","prioridade":1},
  {"id":101127,"nome":"Purificadores e fragrâncias caseiras","grupo":"Utilidades","prioridade":1},
  {"id":101174,"nome":"Prateleiras e racks","grupo":"Decoração","prioridade":1},
  {"id":101809,"nome":"Ferramentas de soldagem","grupo":"Ferramentas","prioridade":1},
  {"id":101227,"nome":"Tábuas de cortar","grupo":"Potes e cozinha","prioridade":1},
  {"id":101212,"nome":"Papel higiênico","grupo":"Limpeza","prioridade":1},
  {"id":101145,"nome":"Protetores de colchão","grupo":"Utilidades","prioridade":1},
  {"id":101810,"nome":"Sopradores","grupo":"Ferramentas","prioridade":1},
  {"id":101228,"nome":"Facas e tesouras de cozinha","grupo":"Potes e cozinha","prioridade":1},
  {"id":101146,"nome":"Cobertores, edredons e colchas","grupo":"Utilidades","prioridade":1},
  {"id":101193,"nome":"Bombas de ar","grupo":"Ferramentas","prioridade":1},
  {"id":101229,"nome":"Batedores de claras","grupo":"Potes e cozinha","prioridade":1},
  {"id":101147,"nome":"Travesseiros","grupo":"Utilidades","prioridade":1},
  {"id":101195,"nome":"Carros de ferramentas","grupo":"Ferramentas","prioridade":1},
  {"id":101230,"nome":"Abridores","grupo":"Potes e cozinha","prioridade":1},
  {"id":101148,"nome":"Lençóis e fronhas","grupo":"Utilidades","prioridade":1},
  {"id":101187,"nome":"Luvas, óculos e máscaras de proteção","grupo":"Ferramentas","prioridade":1},
  {"id":101231,"nome":"Copos e colheres de medição","grupo":"Potes e cozinha","prioridade":1},
  {"id":101790,"nome":"Toalhas de banho","grupo":"Utilidades","prioridade":1},
  {"id":101232,"nome":"Peneiras e escorredores","grupo":"Potes e cozinha","prioridade":1},
  {"id":101791,"nome":"Toalhas de rosto e mãos","grupo":"Utilidades","prioridade":1},
  {"id":101233,"nome":"Raladores e descascadores","grupo":"Potes e cozinha","prioridade":1},
  {"id":101234,"nome":"Balanças de cozinha","grupo":"Potes e cozinha","prioridade":1},
  {"id":101235,"nome":"Seladoras","grupo":"Potes e cozinha","prioridade":1},
  {"id":101238,"nome":"Jarras","grupo":"Potes e cozinha","prioridade":1},
  {"id":101239,"nome":"Xícaras e canecas","grupo":"Potes e cozinha","prioridade":1},
  {"id":101240,"nome":"Copos e taças","grupo":"Potes e cozinha","prioridade":1},
  {"id":101241,"nome":"Garrafas de água","grupo":"Potes e cozinha","prioridade":1},
  {"id":101242,"nome":"Tigelas","grupo":"Potes e cozinha","prioridade":1},
  {"id":101243,"nome":"Pratos","grupo":"Potes e cozinha","prioridade":1},
  {"id":101244,"nome":"Talheres","grupo":"Potes e cozinha","prioridade":1},
  {"id":101245,"nome":"Canudos","grupo":"Potes e cozinha","prioridade":1},
  {"id":101246,"nome":"Protetores para alimentos","grupo":"Potes e cozinha","prioridade":1},
  {"id":101247,"nome":"Jogos americanos","grupo":"Potes e cozinha","prioridade":1},
  {"id":101164,"nome":"Toalhas de mesa","grupo":"Potes e cozinha","prioridade":1},
  {"id":101138,"nome":"Escovas e buchas de banho","grupo":"Hidráulica e Banheiro","prioridade":2},
  {"id":101803,"nome":"Geradores de energia","grupo":"Elétrica e Iluminação","prioridade":2},
  {"id":101179,"nome":"Fertilizantes e adubos","grupo":"Jardim e Área Externa","prioridade":2},
  {"id":101144,"nome":"Esteiras de resfriamento","grupo":"Utilidades","prioridade":2},
  {"id":101128,"nome":"Óleos essenciais","grupo":"Decoração","prioridade":2},
  {"id":101168,"nome":"Camas, cabeceiras e colchões","grupo":"Utilidades","prioridade":2},
  {"id":101153,"nome":"Flores","grupo":"Decoração","prioridade":2},
  {"id":101169,"nome":"Escrivaninhas e mesas","grupo":"Utilidades","prioridade":2},
  {"id":101158,"nome":"Relógios","grupo":"Decoração","prioridade":2},
  {"id":101170,"nome":"Guarda-roupas","grupo":"Utilidades","prioridade":2},
  {"id":101171,"nome":"Bancos, cadeiras e banquetas","grupo":"Utilidades","prioridade":2},
  {"id":101172,"nome":"Sofás","grupo":"Utilidades","prioridade":2},
  {"id":101173,"nome":"Armários e gabinetes","grupo":"Utilidades","prioridade":2},
  {"id":101250,"nome":"Equipamentos anti-incêndio","grupo":"Utilidades","prioridade":2},
  {"id":101260,"nome":"Organizadores de joias","grupo":"Utilidades","prioridade":2}
];
const MODOS = [
  { nome: "categoria-vendidos", args: id => "productCatId: " + id + ", sortType: 2," },
  { nome: "categoria-comissao", args: id => "productCatId: " + id + ", sortType: 5," },
  { nome: "categoria-simples", args: id => "productCatId: " + id + "," },
  { nome: "lista-3", args: id => "listType: 3, matchId: " + id + "," },
  { nome: "lista-4", args: id => "listType: 4, matchId: " + id + "," }
];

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

async function consultarShopee(argumentos, timeoutMs = 15000, limit = LIMITE_CONSULTA_INDIVIDUAL, incluirCategoria = false, comPaginacao = false) {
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
      ${comPaginacao ? "pageInfo { page limit hasNextPage }" : ""}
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

  return comPaginacao ? { nodes, pageInfo: result.data.productOfferV2.pageInfo } : nodes;
}

function filtrarProdutos(produtos, oficial = null) {
  const aprovados = [];
  let foraDoNicho = 0;
  let foraDosCriterios = 0;
  const amostrasForaNicho = [];
  const amostrasForaCriterios = [];

  for (const produto of produtos) {
    const texto = normalizarTexto(produto.productName);
    // A taxonomia é a fonte primária. Título só veta itens claramente
    // fora do nicho e especializa produtos de casa inteligente.
    const fragranciaCasa = oficial && [101127, 101129, 101128, 101812].includes(oficial.id);
    const textoExclusao = fragranciaCasa ? texto.replace(/\bperfume\b/g, "") : texto;
    const fora = !texto || EXCLUIR.test(textoExclusao) ||
      /\b(meia soquete|meias soquete|meia esportiva|meias esportivas|chinelos|chinelo|macaquinho|body tule|roupao|touca de banho|gamer|cosplay)\b/.test(texto) ||
      (oficial?.id === 101128 && /\b(ingerir|suplemento|terapeutico|tratamento|capsulas)\b/.test(texto));
    const inteligente = CATEGORIAS.find(c => c.nome === "Casa inteligente")?.regex.test(texto);
    const categoria = fora ? null : oficial
      ? (inteligente && [101251, 100719].includes(oficial.id) ? "Casa inteligente" : oficial.grupo)
      : classificarProduto(produto.productName);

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

// Estado novo: não herda a suspensão global nem o mapa aprendido.
export async function downloadShopee() {
  const store = getStore("garimpai-catalogo");
  const chave = "shopee-categorias-oficiais-v1";
  let anterior;
  try {
    anterior = await store.get(chave, { type: "json" });
  } catch (erro) {
    // Não reinicia silenciosamente a paginação se o armazenamento falhar.
    throw new Error("Shopee estado de categorias indisponivel: " + erro.message);
  }
  const estado = anterior && typeof anterior === "object" ? anterior : {};
  const registros = estado.registros && typeof estado.registros === "object" ? estado.registros : {};
  const cursores = Array.isArray(estado.cursores) ? estado.cursores.slice(0, 2) : [0, 0];
  const modoValido = n => Number.isInteger(n) && n >= 0 && n < MODOS.length;
  let preferido = modoValido(estado.preferido) ? estado.preferido : null;
  let sondagem = Number.isSafeInteger(estado.sondagem) && estado.sondagem >= 0 ? estado.sondagem : 0;
  const usados = new Set();
  const candidates = new Map();
  const anuncios = new Set();
  const warnings = [];
  const porCategoria = {};
  let received = 0, successfulQueries = 0, attemptedQueries = 0;
  let rejectedByNiche = 0, rejectedByRules = 0;
  const inicio = Date.now();

  function selecionar(prioridade) {
    const lista = CATEGORIAS_SHOPEE.filter(c => c.prioridade === prioridade);
    const idx = prioridade - 1;
    const cursor = Number.isSafeInteger(cursores[idx]) && cursores[idx] >= 0 ? cursores[idx] % lista.length : 0;
    for (let i = 0; i < lista.length; i++) {
      const pos = (cursor + i) % lista.length;
      const c = lista[pos];
      if (usados.has(c.id) || Number(registros[c.id]?.bloqueioAte || 0) > Date.now()) continue;
      cursores[idx] = (pos + 1) % lista.length;
      return c;
    }
    return null;
  }

  console.log("Shopee cadastro oficial: " + CATEGORIAS_SHOPEE.length + " IDs; modo preferido: " +
    (preferido === null ? "em validacao" : MODOS[preferido].nome));

  for (let i = 0; i < MAX_CONSULTAS; i++) {
    // Deixa margem para a publicação na função agendada.
    if (Date.now() - inicio > 19_000) break;
    const prioridade = i === MAX_CONSULTAS - 1 ? 2 : 1;
    const c = selecionar(prioridade) || selecionar(prioridade === 1 ? 2 : 1);
    if (!c) break;
    usados.add(c.id);
    const reg = registros[c.id] && typeof registros[c.id] === "object" ? registros[c.id] : {};
    registros[c.id] = reg;
    const pagina = Number.isInteger(reg.pagina) && reg.pagina >= 1 && reg.pagina <= MAX_PAGINA ? reg.pagina : 1;
    // A combinação confirmada é reutilizada. Caso contrário, testa
    // modos diferentes e não repete a combinação que acabou de falhar.
    const modo = modoValido(reg.modo) ? reg.modo :
      modoValido(reg.ultimoModoFalho) ? (reg.ultimoModoFalho + 1) % MODOS.length :
      preferido !== null ? preferido : (sondagem++ % MODOS.length);
    attemptedQueries++;
    reg.ultimaConsulta = new Date().toISOString();
    reg.consultas = (Number(reg.consultas) || 0) + 1;
    console.log("Shopee categoria " + c.id + " " + c.nome + " | " + MODOS[modo].nome + " | pagina " + pagina);
    try {
      const args = MODOS[modo].args(c.id) + " page: " + pagina + ",";
      const {nodes, pageInfo} = await consultarShopee(args, 4000, LIMITE_DESCOBERTA, true, true);
      received += nodes.length;
      for (const item of nodes) anuncios.add(String(item.shopId) + "|" + String(item.itemId));
      const correspondentes = nodes.filter(item => Array.isArray(item.productCatIds) &&
        item.productCatIds.some(id => Number(id) === c.id));
      console.log("Shopee validacao do filtro " + c.id + ": " + correspondentes.length + "/" + nodes.length);
      // Página vazia não comprova filtro. Só pode encerrar uma sequência
      // cujo modo para este ID já foi validado com produtos reais.
      if (!nodes.length && reg.modo !== modo) {
        throw new Error("Resposta vazia: filtro ainda nao validado");
      }
      if (nodes.length && correspondentes.length / nodes.length < 0.8) {
        rejectedByNiche += nodes.length;
        throw new Error("Filtro nao refletido em pelo menos 80% dos resultados");
      }
      successfulQueries++;
      rejectedByNiche += nodes.length - correspondentes.length;
      const filtrados = filtrarProdutos(correspondentes, c);
      rejectedByNiche += filtrados.foraDoNicho;
      rejectedByRules += filtrados.foraDosCriterios;
      for (const p of filtrados.aprovados) {
        candidates.set(p.id, p);
        porCategoria[p.categoria] = (porCategoria[p.categoria] || 0) + 1;
      }
      if (correspondentes.length) {
        reg.modo = modo;
        preferido = modo;
      }
      reg.ultimoModoFalho = null;
      reg.errosSeguidos = 0;
      reg.recebidos = (Number(reg.recebidos) || 0) + nodes.length;
      reg.elegiveis = (Number(reg.elegiveis) || 0) + filtrados.aprovados.length;
      reg.ultimoErro = null;
      const temMais = typeof pageInfo?.hasNextPage === "boolean" ? pageInfo.hasNextPage : nodes.length >= LIMITE_DESCOBERTA;
      const fim = !temMais || !nodes.length || pagina >= MAX_PAGINA;
      reg.pagina = fim ? 1 : pagina + 1;
      reg.bloqueioAte = fim ? Date.now() + 24 * HORAS : 0;
      console.log("Shopee categoria OK " + c.id + ": " + filtrados.aprovados.length +
        " elegiveis; proxima pagina " + reg.pagina + (fim ? " (fim; revisita em 24h)" : ""));
    } catch (error) {
      reg.errosSeguidos = (Number(reg.errosSeguidos) || 0) + 1;
      reg.ultimoModoFalho = modo;
      reg.modo = null;
      reg.pagina = pagina;
      reg.ultimoErro = String(error.message).slice(0, 180);
      reg.bloqueioAte = Date.now() + Math.min(24, 2 ** Math.min(reg.errosSeguidos - 1, 5)) * HORAS;
      warnings.push("Shopee categoria " + c.id + ": " + reg.ultimoErro);
      console.error("Shopee categoria ERRO " + c.id + " " + MODOS[modo].nome + ": " + reg.ultimoErro +
        "; demais categorias continuam");
    }
  }

  try {
    await store.setJSON(chave, { registros, cursores, preferido, sondagem, atualizadoEm: new Date().toISOString() });
  } catch (error) {
    warnings.push("Falha ao salvar paginacao Shopee");
    console.warn("Shopee estado nao salvo:", error.message);
  }
  const unique = [...candidates.values()];
  console.log("Shopee categorias mapeadas:", JSON.stringify({
    totalIdsMapeados: CATEGORIAS_SHOPEE.length,
    altaPrioridade: CATEGORIAS_SHOPEE.filter(c => c.prioridade === 1).length,
    secundaria: CATEGORIAS_SHOPEE.filter(c => c.prioridade === 2).length,
    consultasPorCategoria: attemptedQueries, consultasGerais: 0,
    categoriasValidadas: Object.values(registros).filter(r => modoValido(r.modo)).length,
    modoPreferido: preferido === null ? null : MODOS[preferido].nome
  }));
  console.log("Shopee final: " + received + " recebidos; " + rejectedByNiche + " fora do nicho; " +
    rejectedByRules + " fora dos criterios de qualidade; " + unique.length + " elegiveis unicos; " +
    successfulQueries + "/" + attemptedQueries + " consultas OK");
  console.log("Shopee diagnostico:", JSON.stringify({ porCategoria, anunciosDistintosNaColeta: anuncios.size }));
  if (!successfulQueries) warnings.push("Nenhuma consulta direcionada validada nesta rodada");
  return { received, candidates: unique, warnings };
}
