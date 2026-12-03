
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
