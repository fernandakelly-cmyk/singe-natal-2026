
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

import {
  getFirestore,
  collection,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  addDoc,
  updateDoc,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// CONFIGURAÇÃO DO FIREBASE

const firebaseConfig = {
  apiKey: "AIzaSyDarKmPzpWd7gRHeuxUTPn5jocFKGruPHE",
  authDomain: "singe-natal-2026.firebaseapp.com",
  projectId: "singe-natal-2026",
  storageBucket: "singe-natal-2026.firebasestorage.app",
  messagingSenderId: "809893077877",
  appId: "1:809893077877:web:1ef99cd06e6ef50cd2e93c"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// VARIÁVEIS DO SISTEMA

let usuarioAtual = null;
let produtos = [];
let bebidas = [];

let cancelarEscuta = null;
let cancelarEscutaBebidas = null;
let versaoSessao = 0;
let bebidaEmEdicao = null;
let bebidasCarregadas = false;

const el = id => document.getElementById(id);

// FUNÇÕES AUXILIARES

function mensagem(id, texto, erro = false) {
  const elemento = el(id);
  elemento.textContent = texto;
  elemento.className = erro ? "erro" : "sucesso";
}

function moeda(valor) {
  return Number(valor).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

function normalizar(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function criarTexto(tag, texto, classe) {
  const elemento = document.createElement(tag);
  elemento.textContent = texto;

  if (classe) elemento.className = classe;

  return elemento;
}

function criarBotao(texto, acao) {
  const botao = document.createElement("button");

  botao.type = "button";
  botao.textContent = texto;
  botao.style.margin = "8px 6px 0 0";
  botao.addEventListener("click", acao);

  return botao;
}

// LOGIN

el("formLogin").addEventListener("submit", async event => {
  event.preventDefault();

  const email = el("email").value.trim();
  const senha = el("senha").value;

  el("btnLogin").disabled = true;
  mensagem("mensagemLogin", "Entrando...");

  try {
    await signInWithEmailAndPassword(auth, email, senha);
    el("senha").value = "";

  } catch (erro) {

    mensagem(
      "mensagemLogin",
      "Não foi possível entrar. Verifique os dados e a conexão.",
      true
    );

    console.error(erro);

  } finally {
    el("btnLogin").disabled = false;
  }
});

// CONTROLE DE SESSÃO

onAuthStateChanged(auth, async user => {

  const sessao = ++versaoSessao;

  if (cancelarEscuta) {
    cancelarEscuta();
    cancelarEscuta = null;
  }

  if (cancelarEscutaBebidas) {
    cancelarEscutaBebidas();
    cancelarEscutaBebidas = null;
  }

  usuarioAtual = null;
  produtos = [];
  bebidas = [];
  bebidasCarregadas = false;

  limparFormularioBebidas();

  el("telaPrincipal").hidden = true;
  el("telaLogin").hidden = false;
  el("formBebidas").hidden = true;

  el("listaProdutos").replaceChildren();
  el("listaPraia").replaceChildren();
  el("listaBebidas").replaceChildren();
  el("resumoRateio").replaceChildren();

  el("totalBebidas").textContent = "";
  el("permissaoBebidas").textContent = "";

  mensagem("mensagemBebidas", "");
  mensagem("mensagemProdutos", "");

  if (!user) return;

  try {

    const consulta = await getDoc(
      doc(db, "usuarios", user.uid)
    );

    if (sessao !== versaoSessao) return;

    if (!consulta.exists()) {
      throw new Error("Usuário não cadastrado.");
    }

    const dados = consulta.data();

    if (
      dados.ativo !== true ||
      ![1, 2, 3].includes(dados.familia)
    ) {
      throw new Error("Usuário sem autorização.");
    }

    usuarioAtual = {
      ...dados,
      uid: user.uid
    };

    el("saudacao").textContent =
      `Olá, ${dados.nome}!`;

    el("familiaUsuario").textContent =
      `Família ${dados.familia}`;

    mensagem("mensagemLogin", "");

    el("telaLogin").hidden = true;
    el("telaPrincipal").hidden = false;

    abrirModulo("levar");

    configurarPermissaoBebidas();
    carregarProdutos();
    carregarBebidas();

  } catch (erro) {

    if (sessao !== versaoSessao) return;

    mensagem(
      "mensagemLogin",
      "Erro na validação: " + (erro.code || erro.message),
      true
    );

    try {
      await signOut(auth);
    } catch (e) {
      console.error(e);
    }

    console.error(erro);
  }
});

// ENCERRAR SESSÃO

el("btnSair").addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (erro) {
    alert("Não foi possível sair. Tente novamente.");
  }
});

// NAVEGAÇÃO ENTRE MÓDULOS

const modulos = {
  levar: "moduloLevar",
  praia: "moduloPraia",
  bebidas: "moduloBebidas",
  rateio: "moduloRateio"
};

function abrirModulo(nome) {

  Object.entries(modulos).forEach(([chave, id]) => {
    el(id).hidden = chave !== nome;
  });

  document.querySelectorAll("[data-modulo]")
    .forEach(botao => {

      const ativo = botao.dataset.modulo === nome;

      botao.classList.toggle("ativo", ativo);
      botao.setAttribute("aria-pressed", String(ativo));
    });
}

document.querySelectorAll("[data-modulo]")
  .forEach(botao => {
    botao.addEventListener("click", () => {
      abrirModulo(botao.dataset.modulo);
    });
  });

// LEITURA DOS PRODUTOS

function carregarProdutos() {

  const sessao = versaoSessao;

  mensagem("mensagemProdutos", "Carregando produtos...");

  cancelarEscuta = onSnapshot(
    collection(db, "produtos"),

    snapshot => {

      if (sessao !== versaoSessao) return;

      produtos = snapshot.docs.map(item => ({
        ...item.data(),
        id: item.id
      }));

      produtos.sort((a, b) =>
        String(a.nome).localeCompare(
          String(b.nome), "pt-BR"
        )
      );

      atualizarIndicadores();
      renderizarProdutos();
      renderizarPraia();

      mensagem("mensagemProdutos", "");
    },

    erro => {

      if (sessao !== versaoSessao) return;

      produtos = [];

      atualizarIndicadores();
      renderizarProdutos();
      renderizarPraia();

      mensagem(
        "mensagemProdutos",
        "Não foi possível carregar os produtos.",
        true
      );

      console.error(erro);
    }
  );
}

// INDICADORES

function atualizarIndicadores() {

  const lista = produtos.filter(
    p => p.localCompra === "levar"
  );

  el("totalProdutos").textContent = lista.length;

  el("totalDisponiveis").textContent =
    lista.filter(p => p.status === "disponivel").length;

  el("totalReservados").textContent =
    lista.filter(p => p.status === "reservado").length;

  el("totalComprados").textContent =
    lista.filter(p => p.status === "comprado").length;
}

// BUSCA E FILTROS

el("buscaProduto").addEventListener(
  "input", renderizarProdutos
);

el("filtroStatus").addEventListener(
  "change", renderizarProdutos
);

// CARTÕES DE PRODUTOS

function criarCartao(produto) {

  const cartao = document.createElement("article");

  cartao.className = "produto";

  cartao.append(
    criarTexto("h3", produto.nome),
    criarTexto("p", produto.categoria || ""),
    criarTexto(
      "p",
      `${produto.quantidade} ${produto.unidade || ""}`
    )
  );

  return cartao;
}

// LEVAR DE CASA

function renderizarProdutos() {

  const lista = el("listaProdutos");
  lista.replaceChildren();

  if (!usuarioAtual) return;

  const busca = normalizar(el("buscaProduto").value);
  const filtro = el("filtroStatus").value;

  const filtrados = produtos.filter(p => {

    if (p.localCompra !== "levar") return false;

    if (!normalizar(p.nome).includes(busca)) {
      return false;
    }

    if (filtro === "meus") {
      return p.familiaResponsavel === usuarioAtual.familia;
    }

    return filtro === "todos" || p.status === filtro;
  });

  if (filtrados.length === 0) {
    lista.append(
      criarTexto("p", "Nenhum produto encontrado.")
    );
    return;
  }

  const statusTexto = {
    disponivel: "Disponível",
    reservado: "Reservado",
    comprado: "Comprado"
  };

  filtrados.forEach(produto => {

    const cartao = criarCartao(produto);

    const status = criarTexto(
      "span",
      statusTexto[produto.status] || "Indefinido",
      `status ${produto.status}`
    );

    cartao.append(status);

    if (produto.familiaResponsavel > 0) {

      cartao.append(
        criarTexto(
          "p",
          `Responsável: Família ${produto.familiaResponsavel}`
        )
      );
    }

    const acoes = document.createElement("div");

    const minhaFamilia =
      produto.familiaResponsavel === usuarioAtual.familia;

    if (produto.status === "disponivel") {

      acoes.append(
        criarBotao("Reservar", () =>
          alterarProduto(produto.id, "reservar"))
      );

    } else if (
      produto.status === "reservado" && minhaFamilia
    ) {

      acoes.append(
        criarBotao("Marcar como comprado", () =>
          alterarProduto(produto.id, "comprar")),

        criarBotao("Liberar", () =>
          alterarProduto(produto.id, "liberar"))
      );

    } else if (produto.status === "reservado") {

      const bloqueado = criarBotao(
        "Reservado por outra família", () => {}
      );

      bloqueado.disabled = true;
      acoes.append(bloqueado);

    } else if (produto.status === "comprado") {

      const comprado = criarBotao(
        "Produto comprado", () => {}
      );

      comprado.disabled = true;
      acoes.append(comprado);
    }

    cartao.append(acoes);
    lista.append(cartao);
  });
}

// RESERVA, COMPRA E LIBERAÇÃO

async function alterarProduto(id, acao) {

  if (!usuarioAtual) return;

  const familia = usuarioAtual.familia;
  const sessao = versaoSessao;
  const referencia = doc(db, "produtos", id);

  try {

    await runTransaction(db, async transacao => {

      if (sessao !== versaoSessao) {
        throw new Error("Sessão alterada.");
      }

      const consulta = await transacao.get(referencia);

      if (!consulta.exists()) {
        throw new Error("Produto não encontrado.");
      }

      const produto = consulta.data();

      if (produto.localCompra !== "levar") {
        throw new Error("Produto não elegível.");
      }

      if (
        acao === "reservar" &&
        produto.status === "disponivel" &&
        produto.familiaResponsavel === 0
      ) {

        transacao.update(referencia, {
          status: "reservado",
          familiaResponsavel: familia
        });

      } else if (
        acao === "liberar" &&
        produto.status === "reservado" &&
        produto.familiaResponsavel === familia
      ) {

        transacao.update(referencia, {
          status: "disponivel",
          familiaResponsavel: 0
        });

      } else if (
        acao === "comprar" &&
        produto.status === "reservado" &&
        produto.familiaResponsavel === familia
      ) {

        transacao.update(referencia, {
          status: "comprado",
          familiaResponsavel: familia
        });

      } else {

        throw new Error("A situação do produto mudou.");
      }
    });

    if (sessao !== versaoSessao) return;

    mensagem(
      "mensagemProdutos",
      "Produto atualizado com sucesso!"
    );

  } catch (erro) {

    if (sessao !== versaoSessao) return;

    mensagem(
      "mensagemProdutos",
      "Não foi possível atualizar. Verifique a situação do item e sua conexão.",
      true
    );

    console.error(erro);
  }
}

// COMPRAR NA PRAIA

function renderizarPraia() {

  const lista = el("listaPraia");
  lista.replaceChildren();

  const itens = produtos.filter(
    p => p.localCompra === "praia"
  );

  if (itens.length === 0) {

    lista.append(
      criarTexto("p", "Aguardando cadastro dos produtos.")
    );

    return;
  }

  itens.forEach(produto => {
    lista.append(criarCartao(produto));
  });
}

// =====================================
// MÓDULO DE BEBIDAS — EQUIPE JVV
// =====================================

// PERMISSÕES

function podeGerenciarBebidas() {

  if (!usuarioAtual || usuarioAtual.ativo !== true) {
    return false;
  }

  return (
    usuarioAtual.perfil === "admin" ||
    (
      usuarioAtual.familia === 3 &&
      usuarioAtual.gestorBebidas === true
    )
  );
}

function configurarPermissaoBebidas() {

  const permitido = podeGerenciarBebidas();

  el("formBebidas").hidden = !permitido;

  el("permissaoBebidas").textContent = permitido
    ? "Você possui autorização para gerenciar as bebidas."
    : "Acompanhe as bebidas cadastradas pela equipe JVV.";
}

// CARREGAMENTO EM TEMPO REAL

function carregarBebidas() {

  const sessao = versaoSessao;

  bebidasCarregadas = false;

  mensagem("mensagemBebidas", "Carregando bebidas...");

  atualizarRateio();

  cancelarEscutaBebidas = onSnapshot(
    collection(db, "bebidas"),

    snapshot => {

      if (sessao !== versaoSessao) return;

      bebidas = snapshot.docs.map(item => ({
        ...item.data(),
        id: item.id
      }));

      bebidas.sort((a, b) =>
        String(a.nome).localeCompare(
          String(b.nome), "pt-BR"
        )
      );

      bebidasCarregadas = true;

      renderizarBebidas();
      atualizarRateio();

      mensagem("mensagemBebidas", "");
    },

    erro => {

      if (sessao !== versaoSessao) return;

      bebidas = [];
      bebidasCarregadas = false;

      renderizarBebidas();
      atualizarRateio();

      mensagem(
        "mensagemBebidas",
        "Não foi possível carregar as bebidas.",
        true
      );

      console.error(erro);
    }
  );
}

// CÁLCULO EM CENTAVOS

function subtotalCentavos(bebida) {

  const quantidade = Number(bebida.quantidade);
  const preco = Number(bebida.precoUnitario);

  if (
    !Number.isInteger(quantidade) ||
    quantidade < 1 ||
    quantidade > 10000 ||
    !Number.isFinite(preco) ||
    preco < 0 ||
    preco > 10000
  ) {
    return null;
  }

  return quantidade * Math.round(preco * 100);
}

function totalBebidasCentavos() {

  let total = 0;

  for (const bebida of bebidas) {

    const subtotal = subtotalCentavos(bebida);

    if (subtotal === null) return null;

    total += subtotal;

    if (!Number.isSafeInteger(total)) return null;
  }

  return total;
}

// PRÉVIA DO VALOR

function atualizarPreviaBebida() {

  const quantidade = el("quantidadeBebida").value;
  const preco = el("precoBebida").value;

  if (quantidade === "" || preco === "") {

    el("previaBebida").textContent =
      "Subtotal: R$ 0,00";

    return;
  }

  const subtotal = subtotalCentavos({
    quantidade: Number(quantidade),
    precoUnitario: Number(preco)
  });

  el("previaBebida").textContent = subtotal === null
    ? "Verifique os valores informados."
    : `Subtotal: ${moeda(subtotal / 100)}`;
}

el("quantidadeBebida").addEventListener(
  "input", atualizarPreviaBebida
);

el("precoBebida").addEventListener(
  "input", atualizarPreviaBebida
);

// CADASTRAR OU EDITAR BEBIDA

el("formBebidas").addEventListener("submit", async event => {

  event.preventDefault();

  if (!podeGerenciarBebidas()) return;

  const sessao = versaoSessao;
  const idEdicao = bebidaEmEdicao;

  const nome = el("nomeBebida").value.trim();

  const quantidade = Number(
    el("quantidadeBebida").value
  );

  const precoUnitario = Number(
    el("precoBebida").value
  );

  if (
    !nome ||
    nome.length > 100 ||
    el("precoBebida").value === "" ||
    subtotalCentavos({ quantidade, precoUnitario }) === null
  ) {

    mensagem(
      "mensagemBebidas",
      "Preencha os campos corretamente.",
      true
    );

    return;
  }

  const dados = {
    nome,
    quantidade,
    precoUnitario: Math.round(precoUnitario * 100) / 100
  };

  el("salvarBebida").disabled = true;
  el("cancelarBebida").disabled = true;

  try {

    if (idEdicao) {

      await updateDoc(
        doc(db, "bebidas", idEdicao),
        dados
      );

    } else {

      await addDoc(
        collection(db, "bebidas"),
        dados
      );
    }

    if (sessao !== versaoSessao) return;

    limparFormularioBebidas();

    mensagem(
      "mensagemBebidas",
      idEdicao
        ? "Bebida atualizada com sucesso!"
        : "Bebida cadastrada com sucesso!"
    );

  } catch (erro) {

    if (sessao !== versaoSessao) return;

    mensagem(
      "mensagemBebidas",
      "Não foi possível salvar a bebida. Verifique sua conexão e permissão.",
      true
    );

    console.error(erro);

  } finally {

    if (sessao === versaoSessao) {
      el("salvarBebida").disabled = false;
      el("cancelarBebida").disabled = false;
    }
  }
});

// LIMPAR FORMULÁRIO

function limparFormularioBebidas() {

  bebidaEmEdicao = null;

  el("formBebidas").reset();

  el("salvarBebida").textContent =
    "Cadastrar bebida";

  el("salvarBebida").disabled = false;
  el("cancelarBebida").disabled = false;
  el("cancelarBebida").hidden = true;

  atualizarPreviaBebida();
}

el("cancelarBebida").addEventListener("click", () => {
  limparFormularioBebidas();
  mensagem("mensagemBebidas", "");
});

// EDITAR BEBIDA

function editarBebida(bebida) {

  if (!podeGerenciarBebidas()) return;
  if (el("salvarBebida").disabled) return;

  bebidaEmEdicao = bebida.id;

  el("nomeBebida").value = bebida.nome;
  el("quantidadeBebida").value = bebida.quantidade;
  el("precoBebida").value = bebida.precoUnitario;

  el("salvarBebida").textContent =
    "Salvar alterações";

  el("cancelarBebida").hidden = false;

  atualizarPreviaBebida();

  el("formBebidas").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

// EXCLUIR BEBIDA

async function excluirBebida(bebida) {

  if (!podeGerenciarBebidas()) return;

  const sessao = versaoSessao;

  const confirmar = confirm(
    `Deseja excluir "${bebida.nome}" da lista?`
  );

  if (!confirmar) return;

  try {

    await deleteDoc(
      doc(db, "bebidas", bebida.id)
    );

    if (sessao !== versaoSessao) return;

    if (bebidaEmEdicao === bebida.id) {
      limparFormularioBebidas();
    }

    mensagem(
      "mensagemBebidas",
      "Bebida excluída com sucesso!"
    );

  } catch (erro) {

    if (sessao !== versaoSessao) return;

    mensagem(
      "mensagemBebidas",
      "Não foi possível excluir a bebida.",
      true
    );

    console.error(erro);
  }
}

// LISTAGEM DE BEBIDAS

function renderizarBebidas() {

  const lista = el("listaBebidas");

  lista.replaceChildren();

  if (!usuarioAtual) return;

  if (!bebidasCarregadas) {

    el("totalBebidas").textContent =
      "Total indisponível.";

    return;
  }

  const total = totalBebidasCentavos();

  el("totalBebidas").textContent = total === null
    ? "Total indisponível: verifique os registros."
    : `Total de bebidas: ${moeda(total / 100)}`;

  el("totalBebidas").style.fontWeight = "bold";

  if (bebidas.length === 0) {

    lista.append(
      criarTexto("p", "Nenhuma bebida cadastrada.")
    );

    return;
  }

  bebidas.forEach(bebida => {

    const cartao = document.createElement("article");

    cartao.className = "produto";

    const subtotal = subtotalCentavos(bebida);

    cartao.append(
      criarTexto("h3", bebida.nome),

      criarTexto(
        "p",
        `Quantidade: ${bebida.quantidade} un`
      ),

      criarTexto(
        "p",
        `Valor unitário: ${moeda(bebida.precoUnitario)}`
      ),

      criarTexto(
        "strong",
        subtotal === null
          ? "Valor inválido"
          : `Subtotal: ${moeda(subtotal / 100)}`
      )
    );

    if (podeGerenciarBebidas()) {

      const acoes = document.createElement("div");

      const editar = criarBotao(
        "Editar",
        () => editarBebida(bebida)
      );

      const excluir = criarBotao(
        "Excluir",
        () => excluirBebida(bebida)
      );

      excluir.style.backgroundColor = "#B53545";
      excluir.style.color = "#FFFFFF";

      acoes.append(editar, excluir);
      cartao.append(acoes);
    }

    lista.append(cartao);
  });
}

// =====================================
// MÓDULO DE RATEIO
// =====================================

function atualizarRateio() {

  const resumo = el("resumoRateio");

  resumo.replaceChildren();

  if (!usuarioAtual) return;

  if (!bebidasCarregadas) {

    resumo.append(
      criarTexto("p", "Aguardando os dados das bebidas.")
    );

    return;
  }

  const total = totalBebidasCentavos();

  if (total === null) {

    resumo.append(
      criarTexto("p", "Não foi possível calcular o rateio.")
    );

    return;
  }

  const base = Math.floor(total / 3);
  const resto = total % 3;

  const cartaoTotal = document.createElement("article");

  cartaoTotal.className = "produto";

  cartaoTotal.append(
    criarTexto("h3", "🥤 Total de bebidas"),
    criarTexto("h2", moeda(total / 100)),
    criarTexto("p", "Divisão entre as três famílias")
  );

  resumo.append(cartaoTotal);

  for (let familia = 1; familia <= 3; familia++) {

    const valor = base + (familia <= resto ? 1 : 0);

    const cartao = document.createElement("article");

    cartao.className = "produto";

    const minhaFamilia =
      usuarioAtual.familia === familia;

    cartao.append(
      criarTexto(
        "h3",
        minhaFamilia
          ? `Família ${familia} — Minha família`
          : `Família ${familia}`
      ),

      criarTexto("h2", moeda(valor / 100))
    );

    if (minhaFamilia) {
      cartao.style.borderLeft = "5px solid #174C3C";
    }

    resumo.append(cartao);
  }

  resumo.append(
    criarTexto(
      "p",
      "O valor é dividido igualmente entre as três famílias, independentemente do número de integrantes."
    )
  );

  if (resto > 0) {

    resumo.append(
      criarTexto(
        "p",
        "Foi aplicado um ajuste de centavos para que a soma das parcelas corresponda ao total."
      )
    );
  }
}

// =====================================
// SINGE 1.0 — CARTÃO ANIMADO DE NATAL
// =====================================

function iniciarCartaoNatal() {

  const cartao = el("cartaoNatal");
  const estrelas = el("estrelasNatal");
  const botao = el("btnCelebrar");

  if (!cartao || !estrelas || !botao) return;

  let visualizado = false;

  try {
    visualizado =
      sessionStorage.getItem("singeNatal2026") === "sim";
  } catch (erro) {
    console.warn(erro);
  }

  if (visualizado) return;

  estrelas.replaceChildren();

  for (let i = 0; i < 40; i++) {

    const estrela = document.createElement("span");

    estrela.className = "estrela-natal";

    estrela.textContent =
      i % 4 === 0 ? "✦" : "·";

    estrela.style.left =
      `${Math.random() * 98}%`;

    estrela.style.top =
      `${Math.random() * 98}%`;

    estrela.style.fontSize =
      `${9 + Math.random() * 15}px`;

    estrela.style.animationDelay =
      `${Math.random() * 3}s`;

    estrelas.append(estrela);
  }

  cartao.hidden = false;

  document.body.classList.add("cartao-aberto");

  const fundo = document.querySelectorAll(
    "header, main, footer"
  );

  fundo.forEach(elemento => {
    elemento.inert = true;
  });

  botao.focus();

  function fecharCartao() {

    cartao.hidden = true;

    document.body.classList.remove("cartao-aberto");

    fundo.forEach(elemento => {
      elemento.inert = false;
    });

    try {
      sessionStorage.setItem(
        "singeNatal2026", "sim"
      );
    } catch (erro) {
      console.warn(erro);
    }

    document.removeEventListener(
      "keydown", controlarTeclado
    );

    if (!el("telaLogin").hidden) {
      el("email").focus();
    } else {
      el("btnSair").focus();
    }
  }

  function controlarTeclado(evento) {

    if (evento.key === "Escape") {
      fecharCartao();
    }

    if (evento.key === "Tab") {
      evento.preventDefault();
      botao.focus();
    }
  }

  botao.addEventListener(
    "click", fecharCartao, { once: true }
  );

  document.addEventListener(
    "keydown", controlarTeclado
  );
}

iniciarCartaoNatal();

// =====================================
// RECUPERAÇÃO DE SENHA
// =====================================

const btnRecuperar = el("btnRecuperarSenha");

if (btnRecuperar) {

  btnRecuperar.hidden = false;

  btnRecuperar.addEventListener("click", async () => {

    const campoEmail = el("email");
    const email = campoEmail.value.trim();

    if (!email || !campoEmail.checkValidity()) {

      mensagem(
        "mensagemLogin",
        "Informe um e-mail válido para recuperar sua senha.",
        true
      );

      campoEmail.focus();

      return;
    }

    btnRecuperar.disabled = true;

    mensagem(
      "mensagemLogin",
      "Solicitando recuperação de senha..."
    );

    try {

      const { sendPasswordResetEmail } = await import(
        "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js"
      );

      await sendPasswordResetEmail(auth, email);

      mensagem(
        "mensagemLogin",
        "Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha."
      );

    } catch (erro) {

      if (erro.code === "auth/user-not-found") {

        mensagem(
          "mensagemLogin",
          "Se o e-mail estiver cadastrado, você receberá um link para redefinir sua senha."
        );

      } else {

        mensagem(
          "mensagemLogin",
          "Não foi possível solicitar a recuperação. Tente novamente mais tarde.",
          true
        );
      }

      console.error(erro);

    } finally {

      btnRecuperar.disabled = false;
    }
  });
}

// =====================================
// SINGE 1.0 — GESTÃO ADMINISTRATIVA
// =====================================

// Idioma dos e-mails do Firebase

auth.languageCode = "pt-BR";

let produtoEmEdicao = null;
let salvandoProdutoAdmin = false;

function podeAdministrarProdutos() {
  return usuarioAtual?.perfil === "admin"
    && usuarioAtual?.ativo === true;
}

// Seletor de produtos disponíveis

const seletorAdmin = document.createElement("select");

seletorAdmin.id = "seletorProdutoAdmin";

seletorAdmin.setAttribute(
  "aria-label",
  "Selecionar produto para editar ou excluir"
);

const tituloSeletorAdmin = document.createElement("label");

tituloSeletorAdmin.htmlFor = "seletorProdutoAdmin";

tituloSeletorAdmin.textContent =
  "Gerenciar produto existente";

const btnEditarAdmin = document.createElement("button");

btnEditarAdmin.type = "button";
btnEditarAdmin.textContent = "Editar";
btnEditarAdmin.className = "botao-secundario";

const btnExcluirAdmin = document.createElement("button");

btnExcluirAdmin.type = "button";
btnExcluirAdmin.textContent = "Excluir";
btnExcluirAdmin.className = "botao-excluir";
btnExcluirAdmin.style.marginLeft = "8px";

const painelEdicaoAdmin = document.createElement("div");

painelEdicaoAdmin.append(
  tituloSeletorAdmin,
  seletorAdmin,
  btnEditarAdmin,
  btnExcluirAdmin
);

el("formProduto").before(painelEdicaoAdmin);

// Atualização dos produtos disponíveis

function atualizarGestaoAdmin() {

  const permitido = podeAdministrarProdutos();

  el("areaAdministrativa").hidden = !permitido;

  if (!permitido) return;

  const selecionado = seletorAdmin.value;

  seletorAdmin.replaceChildren();

  const inicial = document.createElement("option");

  inicial.value = "";
  inicial.textContent = "Selecione um produto";

  seletorAdmin.append(inicial);

  produtos.filter(produto =>
    produto.status === "disponivel" &&
    produto.familiaResponsavel === 0 &&
    !("quantidadeComprada" in produto) &&
    !("precoUnitarioCentavos" in produto)
  ).forEach(produto => {

    const opcao = document.createElement("option");

    opcao.value = produto.id;

    const local = produto.localCompra === "levar"
      ? "Casa"
      : "Praia";

    opcao.textContent =
      `${produto.nome} — ${local}`;

    seletorAdmin.append(opcao);
  });

  seletorAdmin.value = selecionado;

  atualizarBotoesAdmin();
}

function atualizarBotoesAdmin() {

  const bloqueado =
    !seletorAdmin.value ||
    salvandoProdutoAdmin;

  btnEditarAdmin.disabled = bloqueado;
  btnExcluirAdmin.disabled = bloqueado;

  el("btnAdicionarProduto").disabled =
    salvandoProdutoAdmin;
}

seletorAdmin.addEventListener(
  "change",
  atualizarBotoesAdmin
);

// Limpar formulário

function limparFormularioProduto() {

  produtoEmEdicao = null;

  el("formProduto").reset();

  el("formProduto").hidden = true;

  el("localProduto").disabled = false;

  el("tituloFormProduto").textContent =
    "Cadastrar novo produto";

  el("salvarProduto").textContent =
    "Cadastrar produto";
}

// Abrir cadastro

el("btnAdicionarProduto").addEventListener(
  "click", () => {

    if (!podeAdministrarProdutos()) return;

    limparFormularioProduto();

    el("localProduto").value =
      el("moduloPraia").hidden
        ? "levar"
        : "praia";

    el("formProduto").hidden = false;

    mensagem("mensagemAdmin", "");

    el("nomeProduto").focus();
  }
);

// Cancelar cadastro ou edição

el("cancelarProduto").addEventListener(
  "click", limparFormularioProduto
);

// Editar produto

btnEditarAdmin.addEventListener("click", () => {

  if (!podeAdministrarProdutos()) return;

  const produto = produtos.find(
    item => item.id === seletorAdmin.value
  );

  if (!produto ||
      produto.status !== "disponivel" ||
      produto.familiaResponsavel !== 0) {

    mensagem(
      "mensagemAdmin",
      "Este produto não está disponível para edição.",
      true
    );

    return;
  }

  produtoEmEdicao = produto.id;

  el("nomeProduto").value = produto.nome;

  el("categoriaProduto").value =
    produto.categoria;

  el("quantidadeProduto").value =
    produto.quantidade;

  el("unidadeProduto").value =
    produto.unidade;

  el("localProduto").value =
    produto.localCompra;

  el("localProduto").disabled = true;

  el("tituloFormProduto").textContent =
    "Editar produto";

  el("salvarProduto").textContent =
    "Salvar alterações";

  el("formProduto").hidden = false;

  mensagem("mensagemAdmin", "");

  el("nomeProduto").focus();
});

// Salvar produto

el("formProduto").addEventListener(
  "submit", async evento => {

    evento.preventDefault();

    if (!podeAdministrarProdutos() ||
        salvandoProdutoAdmin) return;

    const sessao = versaoSessao;

    const idEdicao = produtoEmEdicao;

    const nome =
      el("nomeProduto").value.trim();

    const categoria =
      el("categoriaProduto").value.trim();

    const quantidade =
      Number(el("quantidadeProduto").value);

    const unidade =
      el("unidadeProduto").value.trim();

    const localCompra =
      el("localProduto").value;

    if (
      !nome || nome.length > 100 ||
      !categoria || categoria.length > 100 ||
      !unidade || unidade.length > 30 ||
      !Number.isFinite(quantidade) ||
      quantidade <= 0 ||
      quantidade > 10000 ||
      !["levar", "praia"].includes(localCompra)
    ) {

      mensagem(
        "mensagemAdmin",
        "Confira os dados do produto.",
        true
      );

      return;
    }

    salvandoProdutoAdmin = true;

    el("salvarProduto").disabled = true;
    el("cancelarProduto").disabled = true;

    atualizarBotoesAdmin();

    try {

      const dados = {
        nome,
        categoria,
        quantidade,
        unidade
      };

      if (idEdicao) {

        const referencia = doc(
          db, "produtos", idEdicao
        );

        await runTransaction(
          db, async transacao => {

            const registro =
              await transacao.get(referencia);

            if (!registro.exists()) {
              throw new Error(
                "Produto não encontrado."
              );
            }

            const atual = registro.data();

            if (
              atual.status !== "disponivel" ||
              atual.familiaResponsavel !== 0
            ) {
              throw new Error(
                "Produto não está mais disponível."
              );
            }

            transacao.update(referencia, dados);
          }
        );

      } else {

        await addDoc(
          collection(db, "produtos"),
          {
            ...dados,
            localCompra,
            status: "disponivel",
            familiaResponsavel: 0
          }
        );
      }

      if (sessao !== versaoSessao) return;

      limparFormularioProduto();

      mensagem(
        "mensagemAdmin",
        idEdicao
          ? "Produto atualizado com sucesso!"
          : "Produto cadastrado com sucesso!"
      );

    } catch (erro) {

      console.error(erro);

      if (sessao === versaoSessao) {

        mensagem(
          "mensagemAdmin",
          "Não foi possível salvar. Confira se o produto continua disponível.",
          true
        );
      }

    } finally {

      salvandoProdutoAdmin = false;

      el("salvarProduto").disabled = false;
      el("cancelarProduto").disabled = false;

      atualizarBotoesAdmin();
    }
  }
);

// Excluir produto

btnExcluirAdmin.addEventListener(
  "click", async () => {

    if (!podeAdministrarProdutos() ||
        salvandoProdutoAdmin) return;

    const produto = produtos.find(
      item => item.id === seletorAdmin.value
    );

    if (!produto) return;

    if (!confirm(
      `Deseja realmente excluir ${produto.nome}?`
    )) return;

    const sessao = versaoSessao;

    salvandoProdutoAdmin = true;

    el("salvarProduto").disabled = true;
    el("cancelarProduto").disabled = true;

    atualizarBotoesAdmin();

    try {

      const referencia = doc(
        db, "produtos", produto.id
      );

      await runTransaction(
        db, async transacao => {

          const registro =
            await transacao.get(referencia);

          if (!registro.exists()) {
            throw new Error(
              "Produto não encontrado."
            );
          }

          const atual = registro.data();

          if (
            atual.status !== "disponivel" ||
            atual.familiaResponsavel !== 0 ||
            "quantidadeComprada" in atual ||
            "precoUnitarioCentavos" in atual
          ) {
            throw new Error(
              "Produto protegido contra exclusão."
            );
          }

          transacao.delete(referencia);
        }
      );

      if (sessao !== versaoSessao) return;

      if (produtoEmEdicao === produto.id) {
        limparFormularioProduto();
      }

      mensagem(
        "mensagemAdmin",
        "Produto excluído com sucesso!"
      );

    } catch (erro) {

      console.error(erro);

      if (sessao === versaoSessao) {

        mensagem(
          "mensagemAdmin",
          "Não foi possível excluir. O produto pode estar protegido.",
          true
        );
      }

    } finally {

      salvandoProdutoAdmin = false;

      el("salvarProduto").disabled = false;
      el("cancelarProduto").disabled = false;

      atualizarBotoesAdmin();
    }
  }
);

// Integração com a atualização em tempo real

const renderizarProdutosOriginalAdmin =
  renderizarProdutos;

renderizarProdutos = function (...argumentos) {

  renderizarProdutosOriginalAdmin(...argumentos);

  atualizarGestaoAdmin();
};

// Limpeza da área administrativa ao sair

onAuthStateChanged(auth, usuario => {

  el("areaAdministrativa").hidden = true;

  limparFormularioProduto();

  seletorAdmin.replaceChildren();

  mensagem("mensagemAdmin", "");
});

atualizarGestaoAdmin();



// =====================================
// SINGE 1.0 — COMPRAS NA PRAIA
// =====================================

let produtosCarregados = false;
let compraPraiaEmEdicao = null;
let salvandoCompraPraia = false;

function podeGerenciarPraia() {
  return podeAdministrarProdutos();
}

function subtotalPraiaCentavos(produto) {

  const quantidade = produto.quantidadeComprada;
  const preco = produto.precoUnitarioCentavos;

  if (
    typeof quantidade !== "number" ||
    !Number.isFinite(quantidade) ||
    quantidade <= 0 ||
    quantidade > 10000 ||
    !Number.isInteger(preco) ||
    preco < 0 ||
    preco > 1000000
  ) {
    return null;
  }

  return Math.round(quantidade * preco);
}

function totalPraiaCentavos() {

  if (!produtosCarregados) return null;

  let total = 0;

  for (const produto of produtos) {

    if (
      produto.localCompra !== "praia" ||
      produto.status !== "comprado"
    ) continue;

    const subtotal = subtotalPraiaCentavos(produto);

    if (subtotal === null) return null;

    total += subtotal;

    if (!Number.isSafeInteger(total)) return null;
  }

  return total;
}

// =====================================
// FORMULÁRIO DE COMPRA
// =====================================

const formCompraPraia = document.createElement("form");

formCompraPraia.id = "formCompraPraia";
formCompraPraia.className = "produto";
formCompraPraia.hidden = true;

formCompraPraia.innerHTML = `
  <h3 id="tituloCompraPraia">Registrar compra</h3>

  <p id="planejamentoCompraPraia"></p>

  <label for="quantidadeRealPraia">
    Quantidade comprada
  </label>

  <input
    id="quantidadeRealPraia"
    type="number"
    min="0.001"
    max="10000"
    step="0.001"
    required
  >

  <label for="precoRealPraia">
    Valor unitário (R$)
  </label>

  <input
    id="precoRealPraia"
    type="number"
    min="0"
    max="10000"
    step="0.01"
    required
  >

  <p>
    <strong id="previaCompraPraia">
      Subtotal: R$ 0,00
    </strong>
  </p>

  <button id="salvarCompraPraia" type="submit">
    Registrar compra
  </button>

  <button
    id="cancelarCompraPraia"
    class="botao-secundario"
    type="button"
  >
    Cancelar
  </button>

  <p id="mensagemFormPraia" role="status"></p>
`;

el("listaPraia").before(formCompraPraia);

function limparCompraPraia() {

  compraPraiaEmEdicao = null;

  formCompraPraia.reset();
  formCompraPraia.hidden = true;

  el("salvarCompraPraia").disabled = false;
  el("cancelarCompraPraia").disabled = false;

  mensagem("mensagemFormPraia", "");
}

function dadosCompraPraia() {

  const quantidade = el("quantidadeRealPraia").value;
  const preco = el("precoRealPraia").value;

  if (quantidade === "" || preco === "") {
    return null;
  }

  return {
    quantidadeComprada: Number(quantidade),
    precoUnitarioCentavos:
      Math.round(Number(preco) * 100)
  };
}

function atualizarPreviaPraia() {

  const dados = dadosCompraPraia();

  const subtotal = dados
    ? subtotalPraiaCentavos(dados)
    : null;

  el("previaCompraPraia").textContent =
    subtotal === null
      ? "Informe a quantidade e o valor."
      : `Subtotal: ${moeda(subtotal / 100)}`;
}

el("quantidadeRealPraia").addEventListener(
  "input", atualizarPreviaPraia
);

el("precoRealPraia").addEventListener(
  "input", atualizarPreviaPraia
);

el("cancelarCompraPraia").addEventListener(
  "click", limparCompraPraia
);

function abrirCompraPraia(produto) {

  if (
    !podeGerenciarPraia() ||
    salvandoCompraPraia
  ) return;

  compraPraiaEmEdicao = produto.id;

  el("tituloCompraPraia").textContent =
    produto.nome;

  el("planejamentoCompraPraia").textContent =
    `Quantidade planejada: ${produto.quantidade} ${produto.unidade}`;

  el("quantidadeRealPraia").value =
    produto.quantidadeComprada ??
    produto.quantidade;

  el("precoRealPraia").value =
    Number.isInteger(produto.precoUnitarioCentavos)
      ? produto.precoUnitarioCentavos / 100
      : "";

  el("salvarCompraPraia").textContent =
    produto.status === "comprado"
      ? "Salvar alterações"
      : "Registrar compra";

  mensagem("mensagemFormPraia", "");

  formCompraPraia.hidden = false;

  atualizarPreviaPraia();

  formCompraPraia.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

// =====================================
// SALVAR COMPRA NA PRAIA
// =====================================

formCompraPraia.addEventListener(
  "submit", async evento => {

    evento.preventDefault();

    if (
      !podeGerenciarPraia() ||
      !compraPraiaEmEdicao ||
      salvandoCompraPraia
    ) return;

    const dados = dadosCompraPraia();

    if (
      !dados ||
      subtotalPraiaCentavos(dados) === null
    ) {

      mensagem(
        "mensagemFormPraia",
        "Confira a quantidade e o valor.",
        true
      );

      return;
    }

    const sessao = versaoSessao;
    const id = compraPraiaEmEdicao;

    salvandoCompraPraia = true;

    el("salvarCompraPraia").disabled = true;
    el("cancelarCompraPraia").disabled = true;

    try {

      const referencia = doc(db, "produtos", id);

      await runTransaction(db, async transacao => {

        const registro =
          await transacao.get(referencia);

        if (
          sessao !== versaoSessao ||
          !podeGerenciarPraia() ||
          !registro.exists()
        ) {
          throw new Error("Operação indisponível.");
        }

        const atual = registro.data();

        if (
          atual.localCompra !== "praia" ||
          atual.familiaResponsavel !== 0 ||
          !["disponivel", "comprado"]
            .includes(atual.status)
        ) {
          throw new Error("Produto não elegível.");
        }

        transacao.update(referencia, {
          status: "comprado",
          ...dados
        });
      });

      if (sessao !== versaoSessao) return;

      limparCompraPraia();

      mensagem(
        "mensagemPraia",
        "Compra registrada com sucesso!"
      );

    } catch (erro) {

      console.error(erro);

      if (sessao === versaoSessao) {

        mensagem(
          "mensagemFormPraia",
          "Não foi possível registrar a compra.",
          true
        );
      }

    } finally {

      salvandoCompraPraia = false;

      if (sessao === versaoSessao) {

        el("salvarCompraPraia").disabled = false;
        el("cancelarCompraPraia").disabled = false;
      }
    }
  }
);

// =====================================
// DESFAZER COMPRA
// =====================================

async function desfazerCompraPraia(produto) {

  if (
    !podeGerenciarPraia() ||
    salvandoCompraPraia
  ) return;

  if (!confirm(
    `Deseja desfazer a compra de ${produto.nome}?`
  )) return;

  const sessao = versaoSessao;

  salvandoCompraPraia = true;

  try {

    const { deleteField } = await import(
      "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js"
    );

    if (sessao !== versaoSessao) return;

    const referencia = doc(
      db, "produtos", produto.id
    );

    await runTransaction(db, async transacao => {

      const registro =
        await transacao.get(referencia);

      if (
        sessao !== versaoSessao ||
        !podeGerenciarPraia() ||
        !registro.exists()
      ) {
        throw new Error("Operação indisponível.");
      }

      const atual = registro.data();

      if (
        atual.localCompra !== "praia" ||
        atual.status !== "comprado" ||
        atual.familiaResponsavel !== 0
      ) {
        throw new Error("Compra não encontrada.");
      }

      transacao.update(referencia, {

        status: "disponivel",

        quantidadeComprada: deleteField(),

        precoUnitarioCentavos: deleteField()
      });
    });

    if (sessao !== versaoSessao) return;

    limparCompraPraia();

    mensagem(
      "mensagemPraia",
      "Compra desfeita com sucesso!"
    );

  } catch (erro) {

    console.error(erro);

    if (sessao === versaoSessao) {

      mensagem(
        "mensagemPraia",
        "Não foi possível desfazer a compra.",
        true
      );
    }

  } finally {

    salvandoCompraPraia = false;
  }
}

// =====================================
// INDICADORES E LISTAGEM DA PRAIA
// =====================================

renderizarPraia = function () {

  const lista = el("listaPraia");

  lista.replaceChildren();

  el("controlesPraia").hidden = !usuarioAtual;

  if (!usuarioAtual) return;

  el("permissaoPraia").textContent =
    podeGerenciarPraia()
      ? "Você é responsável pelo registro das compras."
      : "Acompanhe as compras realizadas e os valores.";

  if (!produtosCarregados) {

    el("totalProdutosPraia").textContent = "—";
    el("totalPendentesPraia").textContent = "—";
    el("totalCompradosPraia").textContent = "—";

    el("totalPraia").textContent =
      "Aguardando dados";

    return;
  }

  const itens = produtos.filter(
    p => p.localCompra === "praia"
  );

  el("totalProdutosPraia").textContent =
    itens.length;

  el("totalPendentesPraia").textContent =
    itens.filter(
      p => p.status === "disponivel"
    ).length;

  el("totalCompradosPraia").textContent =
    itens.filter(
      p => p.status === "comprado"
    ).length;

  const total = totalPraiaCentavos();

  el("totalPraia").textContent =
    total === null
      ? "Total indisponível"
      : moeda(total / 100);

  const busca = normalizar(
    el("buscaPraia").value
  );

  const filtro = el("filtroPraia").value;

  const filtrados = itens.filter(produto =>

    normalizar(produto.nome).includes(busca) &&

    (
      filtro === "todos" ||
      produto.status === filtro
    )
  );

  if (!filtrados.length) {

    lista.append(
      criarTexto("p", "Nenhum produto encontrado.")
    );

    return;
  }

  filtrados.forEach(produto => {

    const cartao = document.createElement("article");

    cartao.className = "produto";

    cartao.append(

      criarTexto("h3", produto.nome),

      criarTexto("p", produto.categoria),

      criarTexto(
        "p",
        `Planejado: ${produto.quantidade} ${produto.unidade}`
      )
    );

    const comprado =
      produto.status === "comprado";

    const pendente =
      produto.status === "disponivel";

    cartao.append(

      criarTexto(
        "span",
        comprado
          ? "Comprado"
          : pendente
            ? "Pendente"
            : "Situação indefinida",
        `status ${produto.status}`
      )
    );

    if (comprado) {

      const subtotal =
        subtotalPraiaCentavos(produto);

      cartao.append(

        criarTexto(
          "p",
          `Comprado: ${produto.quantidadeComprada} ${produto.unidade}`
        ),

        criarTexto(
          "p",
          `Valor unitário: ${moeda(produto.precoUnitarioCentavos / 100)}`
        ),

        criarTexto(
          "strong",
          subtotal === null
            ? "Valor indisponível"
            : `Subtotal: ${moeda(subtotal / 100)}`
        )
      );
    }

    if (podeGerenciarPraia()) {

      const acoes = document.createElement("div");

      if (comprado) {

        const editar = criarBotao(
          "Editar compra",
          () => abrirCompraPraia(produto)
        );

        const desfazer = criarBotao(
          "Desfazer compra",
          () => desfazerCompraPraia(produto)
        );

        desfazer.className = "botao-excluir";

        acoes.append(editar, desfazer);

      } else if (pendente) {

        acoes.append(

          criarBotao(
            "Registrar compra",
            () => abrirCompraPraia(produto)
          )
        );
      }

      cartao.append(acoes);
    }

    lista.append(cartao);
  });
};

el("buscaPraia").addEventListener(
  "input", renderizarPraia
);

el("filtroPraia").addEventListener(
  "change", renderizarPraia
);

// =====================================
// RATEIO INTEGRADO
// =====================================

function parcelaFamilia(total, familia) {

  const base = Math.floor(total / 3);
  const resto = total % 3;

  return base + (familia <= resto ? 1 : 0);
}

atualizarRateio = function () {

  const resumo = el("resumoRateio");

  resumo.replaceChildren();

  if (!usuarioAtual) return;

  el("descricaoRateio").textContent =
    "As despesas com bebidas e compras na praia são divididas igualmente entre as três famílias.";

  if (
    !produtosCarregados ||
    !bebidasCarregadas
  ) {

    resumo.append(
      criarTexto(
        "p",
        "Aguardando os dados financeiros."
      )
    );

    return;
  }

  const totalPraia = totalPraiaCentavos();

  const totalBebidas = totalBebidasCentavos();

  if (
    totalPraia === null ||
    totalBebidas === null ||
    !Number.isSafeInteger(totalPraia + totalBebidas)
  ) {

    resumo.append(
      criarTexto(
        "p",
        "Não foi possível calcular o rateio."
      )
    );

    return;
  }

  const totalGeral = totalPraia + totalBebidas;

  function cartaoFinanceiro(titulo, valor) {

    const cartao = document.createElement("article");

    cartao.className = "produto";

    cartao.append(

      criarTexto("h3", titulo),

      criarTexto("h2", moeda(valor / 100))
    );

    return cartao;
  }

  resumo.append(

    cartaoFinanceiro(
      "🌴 Compras na praia", totalPraia
    ),

    cartaoFinanceiro(
      "🥤 Bebidas", totalBebidas
    ),

    cartaoFinanceiro(
      "💰 Total geral", totalGeral
    )
  );

  for (let familia = 1; familia <= 3; familia++) {

    const praia = parcelaFamilia(
      totalPraia, familia
    );

    const bebida = parcelaFamilia(
      totalBebidas, familia
    );

    const cartao = document.createElement("article");

    cartao.className = "produto";

    const minhaFamilia =
      usuarioAtual.familia === familia;

    cartao.append(

      criarTexto(
        "h3",
        minhaFamilia
          ? `Família ${familia} — Minha família`
          : `Família ${familia}`
      ),

      criarTexto(
        "p",
        `Praia: ${moeda(praia / 100)}`
      ),

      criarTexto(
        "p",
        `Bebidas: ${moeda(bebida / 100)}`
      ),

      criarTexto(
        "h2",
        moeda((praia + bebida) / 100)
      )
    );

    if (minhaFamilia) {

      cartao.style.borderLeft =
        "5px solid #174D3D";
    }

    resumo.append(cartao);
  }

  resumo.append(

    criarTexto(
      "p",
      "Divisão igualitária entre as três famílias, independentemente do número de integrantes."
    )
  );

  if (
    totalPraia % 3 !== 0 ||
    totalBebidas % 3 !== 0
  ) {

    resumo.append(

      criarTexto(
        "p",
        "Os centavos restantes são distribuídos entre as famílias para que a soma das parcelas corresponda ao total."
      )
    );
  }
};

// =====================================
// INTEGRAÇÃO EM TEMPO REAL
// =====================================

carregarProdutos = function () {

  const sessao = versaoSessao;

  produtosCarregados = false;

  mensagem(
    "mensagemProdutos",
    "Carregando produtos..."
  );

  mensagem(
    "mensagemPraia",
    "Carregando produtos..."
  );

  renderizarPraia();
  atualizarRateio();

  cancelarEscuta = onSnapshot(

    collection(db, "produtos"),

    snapshot => {

      if (sessao !== versaoSessao) return;

      produtos = snapshot.docs.map(item => ({
        ...item.data(),
        id: item.id
      }));

      produtos.sort((a, b) =>

        String(a.nome).localeCompare(
          String(b.nome), "pt-BR"
        )
      );

      produtosCarregados = true;

      atualizarIndicadores();
      renderizarProdutos();
      renderizarPraia();
      atualizarRateio();

      mensagem("mensagemProdutos", "");

      if (
        el("mensagemPraia").textContent ===
        "Carregando produtos..."
      ) {
        mensagem("mensagemPraia", "");
      }
    },

    erro => {

      if (sessao !== versaoSessao) return;

      produtos = [];
      produtosCarregados = false;

      [
        "totalProdutos",
        "totalDisponiveis",
        "totalReservados",
        "totalComprados"
      ].forEach(id => {
        el(id).textContent = "—";
      });

      el("listaProdutos").replaceChildren();

      atualizarGestaoAdmin();
      renderizarPraia();
      atualizarRateio();

      mensagem(
        "mensagemProdutos",
        "Não foi possível carregar os produtos.",
        true
      );

      mensagem(
        "mensagemPraia",
        "Não foi possível carregar os produtos.",
        true
      );

      console.error(erro);
    }
  );
};

// LIMPEZA AO ALTERAR A SESSÃO

onAuthStateChanged(auth, () => {

  produtosCarregados = false;

  limparCompraPraia();

  el("controlesPraia").hidden = true;

  el("buscaPraia").value = "";
  el("filtroPraia").value = "todos";

  el("buscaProduto").value = "";
  el("filtroStatus").value = "todos";

  mensagem("mensagemPraia", "");
});

// FIM DA ATUALIZAÇÃO
