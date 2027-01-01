<div align="center">

<a href="https://stone-wpp.kodrava.app/">
  <img src="https://readme-typing-svg.herokuapp.com?font=Fira+Code&weight=700&size=31&pause=1000&color=65E600&center=true&vCenter=true&width=760&lines=STONE+WPP;DOCUMENTA%C3%87%C3%83O+OFICIAL;CRIADO+POR+DYLAN+MODZ" alt="STONE WPP — Documentação Oficial" />
</a>

<br>

<a href="https://stone-wpp.kodrava.app/">
  <img src="./assets/stone-banner.png" alt="Banner oficial Stone WPP — clique para acessar a documentação" width="800" />
</a>

<br><br>

**STONE WPP — Biblioteca modular para WhatsApp em Node.js**

*Conexão • Autenticação • Mensagens • Botões • Grupos • Canais • Extensions*

<br>

<a href="https://github.com/dylan-Modz/stone-wpp-ofc"><img src="./assets/badges/version.svg" alt="Versão 1.1.6 do código no GitHub"></a>
<img src="./assets/badges/node.svg" alt="Node.js 20 ou superior">
<img src="./assets/badges/license.svg" alt="Licença MIT">

<br><br>

<a href="https://stone-wpp.kodrava.app/">
  <img src="./assets/badges/docs.svg" alt="ACESSAR DOCUMENTAÇÃO OFICIAL STONE WPP">
</a>

<br>

**[📖 Clique aqui para abrir o site completo da documentação](https://stone-wpp.kodrava.app/)**

<sub>Guias, referências, comandos, explicações e exemplos de uso organizados no site.</sub>

</div>

---

## Stone WPP 1.1.6 — Sala de voz, formulários, Pix e grupos

- Sala de voz do grupo: abrir, entrar e sair, sem tocar para ninguém (experimental).
- Reação com figurinha, som em figurinhas de pacote e leitura de pacotes recebidos.
- Formulários, botões de pagamento e Pix copia e cola.
- Uma função só para ler respostas de botão, lista e formulário.
- Consulta de vários grupos de uma vez e novas opções de convite e comunidade.

### Sala de voz

```js
await stone.calls.enableVoip()

const callId = await stone.calls.startVoiceChat(groupJid)
await stone.calls.leaveCall(callId)
```

### Formulário e respostas

```js
import { getFormAnswers, getInteractiveResponse } from '@stone-wpp/ofc'

await stone.sendMessage(jid, {
  interactive: {
    text: 'Faça o seu cadastro.',
    form: {
      button: 'Preencher',
      steps: [{ type: 'text', label: 'Dados', fields: [{ id: 'nome', label: 'Nome' }] }]
    }
  }
})

stone.ev.on('messages.upsert', ({ messages }) => {
  for (const message of messages) {
    console.log(getFormAnswers(message), getInteractiveResponse(message)?.id)
  }
})
```

### Pix

```js
import { makePixCode } from '@stone-wpp/ofc'

// total em centavos
const code = makePixCode({ name: 'Minha Loja', key: 'contato@exemplo.com', total: 1990 })
```

### Grupos

```js
const { groups, errors, missing } = await stone.groupMetadataBatch([groupJid])
await stone.groupMemberLinkMode(groupJid, 'admin_link')
await stone.groupRestrictForwarded(groupJid, true)
```

A exibição e as permissões dependem do WhatsApp e da conta usada.

---

## 📚 Documentação

O site oficial concentra os guias, exemplos e referências das funções disponíveis na Stone WPP.

**[📖 Acessar a documentação completa](https://stone-wpp.kodrava.app/)**

| Área | O que você encontra |
| :--- | :--- |
| Conexão e autenticação | Sessão, eventos e reconexão |
| Mensagens e mídias | Envio, recebimento, downloads, arquivos, associações HD e enquetes com imagens |
| Grupos e comunidades | Administração e operações de grupos |
| Canais | Publicações, edição, exclusão, confirmação ACK, enquetes e status experimental |
| Chamadas | Métodos e eventos do novo módulo VoIP |
| Outros módulos | API, armazenamento e extensões |

**Status em canais (experimental):** `stone.sendNewsletterStatus(jid, { text: 'Olá!' })` permite solicitar a publicação de um status em um canal administrado. A função fica no módulo de canais (`lib/Socket/newsletter-status.js`). O suporte depende da liberação do WhatsApp para o canal; o ACK sozinho não confirma a criação nem a exibição do status.

---

## 📦 Instalação

**Requisito:** Node.js 20 ou superior.

```bash
npm install @stone-wpp/ofc
```

Para utilizar o código disponível diretamente no GitHub:

```bash
npm install github:dylan-Modz/stone-wpp-ofc#main
```

---

## ⚡ Exemplo rápido

```js
import createStone, { useMultiFileAuthState } from '@stone-wpp/ofc'

const { state, saveCreds } = await useMultiFileAuthState('./sessao')
const stone = createStone({ auth: state })

stone.ev.on('creds.update', saveCreds)

stone.ev.on('connection.update', ({ connection }) => {
  console.log('[ STONE ]', connection)
})
```

Para explorar os métodos e exemplos de integração, consulte a **[documentação oficial](https://stone-wpp.kodrava.app/)**.

---

## 🔗 LINKS OFICIAIS

| Recurso | Endereço |
| :--- | :--- |
| 📖 **Documentação completa** | **[stone-wpp.kodrava.app](https://stone-wpp.kodrava.app/)** |
| 📦 **Pacote npm** | [@stone-wpp/ofc](https://www.npmjs.com/package/@stone-wpp/ofc) |
| 🛠️ **Código-fonte** | [GitHub — Stone WPP](https://github.com/dylan-Modz/stone-wpp-ofc) |
| 🐛 **Erros e sugestões** | [GitHub Issues](https://github.com/dylan-Modz/stone-wpp-ofc/issues) |

---

<div align="center">

<a href="https://github.com/dylan-Modz">
<img src="https://github.com/dylan-Modz.png?size=150" width="100" height="100" alt="Dylan Modz" />
</a>

### 👨‍💻 Dylan Modz

**Criador e mantenedor da Stone WPP**

<img src="./assets/badges/stone.svg" alt="Stone WPP" />

<br><br>

**Licença MIT** · Projeto independente, sem afiliação oficial com WhatsApp ou Meta.

<br>

<a href="https://stone-wpp.kodrava.app/"><img src="./assets/badges/all-docs.svg" alt="Ver documentação completa"></a>

**STONE WPP • Conecte. Desenvolva. Evolua.**

</div>
