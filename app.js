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
  runTransaction
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// Configuração do Firebase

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

// Variáveis do sistema

let usuarioAtual = null;
let produtos = [];
let cancelarEscuta = null;
let versaoSessao = 0;

const el = id => document.getElementById(id);

// Mensagens

function mensagem(id, texto, erro = false) {
  const elemento = el(id);
  elemento.textContent = texto;
  elemento.className = erro ? "erro" : "sucesso";
}

// Login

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
    console.error(erro.code);
  } finally {
    el("btnLogin").disabled = false;
  }
});

// Controle de sessão

onAuthStateChanged(auth, async user => {

  const sessao = ++versaoSessao;

  if (cancelarEscuta) {
    cancelarEscuta();
    cancelarEscuta = null;
  }

  usuarioAtual = null;
  produtos = [];

  el("telaPrincipal").hidden = true;
  el("telaLogin").hidden = false;
  el("listaProdutos").replaceChildren();
  el("listaPraia").replaceChildren();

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
    carregarProdutos();

  } catch (erro) {
    if (sessao !== versaoSessao) return;

    mensagem(
      "mensagemLogin",
      "Não foi possível validar seu cadastro.",
      true
    );

    try {
      await signOut(auth);
    } catch (e) {
      console.error(e.code);
    }

    console.error(erro);
  }
});

// Encerrar sessão

el("btnSair").addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (erro) {
    mensagem(
      "mensagemProdutos",
      "Não foi possível sair. Tente novamente.",
      true
    );
  }
});

// Navegação entre módulos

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

// Leitura dos produtos em tempo real

function carregarProdutos() {

  mensagem("mensagemProdutos", "Carregando produtos...");

  cancelarEscuta = onSnapshot(
    collection(db, "produtos"),

    snapshot => {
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

// Indicadores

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

// Busca e filtros

el("buscaProduto").addEventListener(
  "input", renderizarProdutos
);

el("filtroStatus").addEventListener(
  "change", renderizarProdutos
);

function normalizar(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// Criação dos cartões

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

// Lista: levar de casa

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

// Reserva, compra e liberação

async function alterarProduto(id, acao) {

  if (!usuarioAtual) return;

  const familia = usuarioAtual.familia;
  const referencia = doc(db, "produtos", id);

  try {

    await runTransaction(db, async transacao => {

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
        throw new Error(
          "A situação do produto mudou."
        );
      }
    });

    mensagem(
      "mensagemProdutos",
      "Produto atualizado com sucesso!"
    );

  } catch (erro) {

    mensagem(
      "mensagemProdutos",
      "Não foi possível atualizar. Verifique a situação do item e sua conexão.",
      true
    );

    console.error(erro);
  }
}

// Lista: comprar na praia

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
