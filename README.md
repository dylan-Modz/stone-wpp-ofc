<div align="center">

<a href="https://stone-wpp.squareweb.app/">
  <img src="https://readme-typing-svg.herokuapp.com?font=Fira+Code&weight=700&size=31&pause=1000&color=00BFFF&center=true&vCenter=true&width=760&lines=STONE+WPP;DOCUMENTA%C3%87%C3%83O+OFICIAL;CRIADO+POR+DYLAN+MODZ" alt="STONE WPP — Documentação Oficial" />
</a>

<br>

<a href="https://stone-wpp.squareweb.app/">
  <img src="https://raw.githubusercontent.com/Yoshirukkj/Download-/main/1b2li6.jpg" alt="Banner oficial Stone WPP — clique para acessar a documentação" width="800" />
</a>

<br><br>

**STONE WPP — Biblioteca modular para WhatsApp em Node.js**

*Conexão • Autenticação • Mensagens • Botões • Grupos • Canais • Extensions*

<br>

<a href="https://github.com/dylan-Modz/stone-wpp-ofc"><img src="https://img.shields.io/badge/VERS%C3%83O-1.1.5-00BFFF?style=for-the-badge&logo=github&logoColor=white&labelColor=111820" alt="Versão 1.1.5 do código no GitHub"></a>
<img src="https://img.shields.io/badge/NODE.JS-20%2B-111820?style=for-the-badge&logo=node.js&logoColor=00BFFF" alt="Node.js 20 ou superior">
<img src="https://img.shields.io/badge/LICENSE-MIT-00BFFF?style=for-the-badge&labelColor=111820" alt="Licença MIT">

<br><br>

<a href="https://stone-wpp.squareweb.app/">
  <img src="https://img.shields.io/badge/ACESSAR-DOCUMENTA%C3%87%C3%83O%20OFICIAL-00BFFF?style=for-the-badge&labelColor=111820&logo=readthedocs&logoColor=white" alt="ACESSAR DOCUMENTAÇÃO OFICIAL STONE WPP">
</a>

<br>

**[📖 Clique aqui para abrir o site completo da documentação](https://stone-wpp.squareweb.app/)**

<sub>Guias, referências, comandos, explicações e exemplos de uso organizados no site.</sub>

</div>

---

## Stone WPP 1.1.5 — Figurinhas, ofertas, grupos e proteção de mídia

- Conversão local de vídeo/GIF para WebP animado de até 60 segundos, em 512 × 512, com compressão adaptativa e limite de bytes.
- Oferta Native Flow com código copiável, link e validade; botão para solicitar o compartilhamento voluntário da localização.
- Metadados e eventos de suspensão de grupos; operações de denúncias destinadas aos administradores.
- Limite de descompactação de histórico (256 MiB por trecho), logs de sincronização sem payloads secretos e restrição de formatos/protocolos usados pelo FFmpeg.
- Nenhuma mudança na conexão, APIs anteriores, pacotes de figurinhas, autenticação ou motor VoIP.

### Figurinhas animadas

```js
import { createAnimatedSticker } from '@stone-wpp/ofc'

const result = await createAnimatedSticker('./video.mp4', {
  maxDurationSeconds: 60,
  maxBytes: 500 * 1024
})

console.log(result.durationMs, result.bytes, result.frames)

await stone.sendMessage(jid, {
  sticker: result.sticker,
  mimetype: result.mimetype,
  isAnimated: result.isAnimated,
  width: result.width,
  height: result.height
})
```

A função aceita Buffer, Uint8Array ou um caminho de arquivo local de até 64 MiB.
Requer FFmpeg com `libwebp_anim` no PATH ou `ffmpegPath` explícito. Sem alterar
a API de envio anterior, prepara a mídia com até 60 s, tenta reduzir qualidade e
quadros para alcançar o limite de bytes, e rejeita o arquivo se não couber sem
encurtar a animação. Use `maxDurationSeconds: 10` se precisar do limite convencional.
`inspectAnimatedSticker(buffer)` lê dimensões, duração, quadros, loop e bytes do
WebP. Duração medida no arquivo não equivale à garantia de reprodução, salvamento
ou encaminhamento por todos os clientes do WhatsApp. A reprodução de 60 s ainda
deve ser confirmada em aparelhos reais.

### Oferta e localização

```js
await stone.sendMessage(jid, {
  interactive: {
    text: 'Confira a nossa promoção.',
    limitedTimeOffer: {
      text: 'Oferta exclusiva',
      copyCode: 'MEU-CUPOM',
      expirationTime: new Date(Date.now() + 24 * 60 * 60 * 1000)
    }
  }
})

await stone.sendMessage(jid, {
  interactive: {
    text: 'Compartilhe sua localização, se desejar.',
    buttons: [{ type: 'send_location', text: 'Enviar localização' }]
  }
})
```

A oferta aceita código ou URL HTTP(S); a validade é um timestamp em
milissegundos ou Date. O cartão usa o formato Native Flow e inclui código ou
link no corpo como alternativa. O botão de localização não gera coordenadas
nem acessa o dispositivo: o destinatário decide se vai compartilhá-las.
Exibição e permissões dependem do cliente e da conta do WhatsApp.

### Administração de grupos

```js
const group = await stone.groupMetadata(groupJid)
console.log(group.suspended, group.allowAdminReports)

stone.ev.on('groups.update', updates => {
  for (const update of updates) {
    if (update.suspended !== undefined) console.log(update.id, update.suspended)
  }
})

await stone.groupAllowAdminReports(groupJid, true)
const reports = await stone.groupFetchAdminReports(groupJid)
await stone.groupReportMessageToAdmins(groupJid, messageKey.id)
```

As operações usam consultas ao servidor; permissões e respostas dependem do
WhatsApp. Denúncia é enviada aos administradores do grupo, não ao WhatsApp.
Os métodos não simulam sucesso quando a consulta é rejeitada.

**Testes locais:** `npm run test:upgrade` (requer FFmpeg com libwebp_anim).
Os testes cobrem geração de WebP real, limites, proteção de histórico,
serialização de ofertas/localização e nós de moderação com transporte simulado.
Não substituem os testes em sessão conectada.

## Stone WPP 1.1.4 — Mensagens e autenticação

- Pacotes nativos de 1 a 60 figurinhas, com capa, autor, emojis e descrição.
- Agendamento nativo de texto, imagem ou vídeo; recebimento e cancelamento pelo protocolo.
- Gerenciamento de username, disponibilidade, chave de acesso e busca por LID.
- Autenticação persistente em SQLite nativo (Node.js com `node:sqlite`).
- `replyButtons` usa Native Flow, sem remover os formatos interativos anteriores.

### Mensagens — figurinhas e agendamentos

```js
await stone.sendMessage(jid, {
  stickerPack: {
    name: 'Meu pacote',
    publisher: 'Meu bot',
    cover: { url: './capa.png' },
    stickers: [{ data: { url: './figurinha.webp' }, emojis: ['😺'] }]
  }
})

const agendada = await stone.sendMessage(jid, { text: 'Bom dia!' }, {
  scheduledTimestamp: new Date(Date.now() + 60 * 60 * 1000)
})
if (agendada) await stone.unscheduleMessage(jid, agendada.key)
```

Pacotes aceitam até 60 arquivos WebP de até 1 MB cada (3 emojis por figurinha);
outros formatos exigem um processador compatível. Agendamentos dependem do
suporte da conta e do servidor, não usam temporizadores no bot. Forneça
`scheduledMessageCache` persistente (get/set/del, por sessão) para manter os
registros de agendamentos através de reinicializações.

### Conta e perfil — username

```js
const perfil = await stone.getUsername()
const disponibilidade = await stone.checkUsernameAvailability('meu_usuario')
const contato = await stone.resolveUsername('outro_usuario')
```

`setUsername`, `removeUsername`, `setUsernameKey`, `removeUsernameKey` e
`fetchUsernames` também estão disponíveis. A consulta respeita a chave
quando exigida; não deduz números telefônicos.

### Autenticação — SQLite

```js
import createStone, { useSqliteAuthState } from '@stone-wpp/ofc'
const { state, saveCreds, close } = await useSqliteAuthState('./session.db')
const stone = createStone({ auth: state })
stone.ev.on('creds.update', saveCreds)
// Após encerrar o socket e concluir as gravações, use await close().
```

Requer Node.js 22.13+ com `node:sqlite` disponível. Use um banco por sessão,
não compartilhado por conexões simultâneas. Não converte automaticamente
uma pasta de autenticação antiga.

### Botões interativos — respostas rápidas

```js
await stone.sendMessage(jid, {
  replyButtons: {
    text: 'Selecione uma opção',
    buttons: [{ id: 'confirmar', text: 'Confirmar' }]
  }
})
```

O suporte de cada cliente/conta depende do WhatsApp. Teste em aparelhos reais
antes de ativar recursos novos em produção.

## Stone WPP 1.1.3 — Exclusão de status de grupo

O método `deleteGroupStatus(jid, key)` solicita a revogação da publicação de status do grupo para todos. Utilize a chave original recebida com `groupStatusMessage` ou `groupStatusMessageV2`:

```js
if (message.key.remoteJid.endsWith('@g.us') &&
    (message.message?.groupStatusMessage || message.message?.groupStatusMessageV2)) {
  await stone.deleteGroupStatus(message.key.remoteJid, message.key)
}
```

Para publicações de outros membros, a conta precisa ser administradora. A resposta é o ID da solicitação enviada, não uma confirmação visual da exclusão em todos os aparelhos. Não utilize esse método em menções de status pessoais.

---

## 🚀 Stone WPP 1.1.2 — novidades

Novos métodos por categoria, mantendo a conexão, o VoIP e as extensões existentes.

**Conta e perfil — QR de contato e foto de perfil**

```js
const link = await stone.getContactQRLink()
console.log(link) // link de compartilhamento, não de pareamento
const contato = await stone.resolveContactQRLink(link)
console.log(contato.jid, contato.name)
const foto = await stone.profilePictureInfo(jid, 'image')
console.log(foto?.id, foto?.url)
// Revoga o link anterior e solicita outro:
const novoLink = await stone.revokeContactQRLink()
```

**Business — links comerciais**

```js
const empresa = await stone.resolveBusinessLink('https://wa.me/message/CODIGO')
console.log(empresa.jid, empresa.name, empresa.message)
```

**Grupos e comunidades — consultas administrativas**

```js
const grupos = await stone.getCommonGroups(usuarioJid)
const permissoes = await stone.groupPermissions(grupoJid)
const participantes = await stone.communityFetchAllParticipants(comunidadeJid)
console.log(grupos, permissoes, participantes)
```

Grupos em comum são calculados a partir dos grupos acessíveis à sessão e dos mapeamentos PN/LID conhecidos. Permissões são estimativas baseadas nos metadados, não garantias de autorização do servidor.

**Canais — canais seguidos e recibos de visualização (experimental)**

```js
const canais = await stone.newsletterFetchAllFollowing()
const encontrados = await stone.newsletterDirectorySearch('figurinhas', { limit: 10 })
// newsletterSearch é um atalho; resultados em encontrados.result
console.log(canais) // metadados brutos retornados pelo servidor
// Use IDs de servidor de publicações realmente visualizadas.
await stone.newsletterMarkViewed(canalJid, ['12345'])
```

**Armazenamento — PostgreSQL opcional**

```js
import { Pool } from 'pg'
import { createPostgresStore } from '@stone-wpp/ofc'

const pool = new Pool({ connectionString: process.env.DATABASE_URL })
const store = await createPostgresStore(pool, { namespace: 'minha-aplicacao' })
await store.set('config', { ativo: true })
console.log(await store.get('config'))
await store.close()
await pool.end()
```

Instale `pg` no seu projeto se usar esse adaptador. O pool pertence à aplicação; namespaces isolam chaves no Store. O adaptador armazena JSON e não substitui automaticamente o armazenamento de credenciais.

**Mensagens — carrosséis, votos e respostas a eventos (experimental)**

```js
await stone.sendCarouselMessage(jid, {
  text: 'Escolha seu plano',
  cards: [
    { image: { url: './semanal.jpg' }, title: 'Semanal', body: '7 dias',
      buttons: [{ id: 'plano7', text: 'Comprar' }] },
    { image: { url: './mensal.jpg' }, title: 'Mensal', body: '30 dias',
      buttons: [{ id: 'plano30', text: 'Comprar' }] }
  ]
})

// Passe a mensagem original completa, não somente a chave:
await stone.sendPollVote(enqueteOriginal, ['Sim'])
await stone.sendEventResponse(eventoOriginal, 'going')
```

O carrossel usa o protocolo de mensagens interativas; cada card tem mídia e botões. Votos em enquetes de texto e respostas a eventos usam o segredo criptográfico da mensagem original. Enquetes de imagem não são suportadas pelo novo método. Não há confirmação de entrega ou exibição apenas pelo retorno do relay.

**Autenticação e eventos — progresso de sincronização**

```js
stone.ev.on('connection.offline-preview', attrs => console.log(attrs))
console.log(stone.getHistorySyncProgress())
```

A prévia expõe os atributos enviados pelo servidor, sem inventar contadores. O progresso retorna as fases observadas nesta sessão (lista vazia quando nenhum dado chegou); não é um percentual global.

> Validação: verificações de lógica com respostas simuladas; operações de rede e PostgreSQL precisam de validação em um ambiente autorizado. A disponibilidade depende da conta e do servidor. Os demais recursos propostos não fazem parte desta entrega.

## 📋 Stone WPP 1.1.1 — melhorias anteriores

- **Mensagens e mídias:** associação explícita de imagens e vídeos HD à mensagem original, sem recodificação automática. Mantém os álbuns existentes.
- **Canais:** edição e exclusão pelo identificador original, confirmação de envio opcional, armazenamento limitado de IDs do servidor e metadados de enquetes corrigidos.
- **Enquetes:** opções de imagem com SHA-256 e vínculo de imagens à enquete original.
- **Chamadas:** processamento serializado por chamada e resolução PN/LID durante a sinalização, preservando o motor de áudio.
- **Conexão:** revisão interna atualizada e fallback consistente.
- **Dependências:** Sharp opcional; mantém os componentes internos necessários.

> Os novos formatos de canais, HD e chamadas exigem testes reais em uma sessão autorizada. A associação HD não gera uma segunda cópia: forneça a mídia original e a cópia HD.

**Mensagens e mídias — HD:** 

```js
const normal = await stone.sendMessage(jid, { image: fotoNormal })
await stone.sendMessage(jid, { image: fotoHD, association: { type: 'HD', parent: normal.key } })
```

**Canais — edição e exclusão:**

```js
const post = await stone.sendMessage(canal, { text: 'Novidade' }, { newsletterWaitForAck: true })
await stone.sendMessage(canal, { text: 'Novidade atualizada', edit: post.key })
await stone.sendMessage(canal, { delete: post.key })
```

## 📋 Stone WPP 1.1.0 — melhorias anteriores

- **Áudio VoIP:** buffer de transmissão com recuperação após interrupções, pré-buffer de 120 ms, transições suaves de 5 ms e proteção contra amostras PCM inválidas. Mantém o codec, o formato de áudio e o fluxo de negociação existentes.
- **Diagnóstico de áudio:** contadores de interrupções, descartes, atrasos e nível do buffer do motor.
- **Canais:** caminhos específicos de upload de mídias, metadados de mídia e identificador de upload, sem reutilizar o cache de mídia criptografada das conversas.
- **Publicações em canais:** metadados de enquetes e opção experimental `newsletterSubscriberOnly`, sujeita ao suporte do WhatsApp.
- **Mensagens:** preservação do contexto de mensagens enviadas por dispositivos vinculados.
- **Conexão:** tratamento de rejeições no upgrade WebSocket sem deixar a conexão pendente.
- **Chamadas:** preservação dos metadados de chamadas após timeout e aceitação, até encerramento ou expiração do cache.
- **Mídias:** execução do FFmpeg sem shell, limite de tempo para miniaturas e correção da detecção do processador de imagens alternativo.

> O motor VoIP permanece experimental. A qualidade final depende também da rede, do áudio de origem e do ambiente de execução. As alterações de canais precisam de validação em uma sessão real.

## 📋 Stone WPP 1.0.9 — melhorias anteriores consolidadas

- Processamento de status e ACKs, inclusive na sincronização offline.
- Correções de hosts de download e recuperação de mídias; limites de espera e diagnóstico de chaves ausentes.
- Perfil Windows Desktop com sincronização de histórico.
- Motor VoIP integrado à mesma sessão autenticada: iniciar, atender, recusar e encerrar chamadas; reprodução de arquivos, áudio ao vivo, eventos e links de chamada.
- Reações, mão levantada, chamadas em grupo e opções experimentais de vídeo.
- Figurinhas com áudio e Lottie, incluindo reconhecimento de mídia e preservação de envelopes de mensagens.
- Diagnóstico de mapeamento PN/LID e sessões criptográficas.
- Melhorias de estabilidade, identificação de dispositivos e integração de mensagens, grupos e canais.

---

## 📚 Documentação

O site oficial concentra os guias, exemplos e referências das funções disponíveis na Stone WPP.

**[📖 Acessar a documentação completa](https://stone-wpp.squareweb.app/)**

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

Para explorar os métodos e exemplos de integração, consulte a **[documentação oficial](https://stone-wpp.squareweb.app/)**.

---

## 🔗 LINKS OFICIAIS

| Recurso | Endereço |
| :--- | :--- |
| 📖 **Documentação completa** | **[stone-wpp.squareweb.app](https://stone-wpp.squareweb.app/)** |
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

<img src="https://img.shields.io/badge/STONE%20WPP-00BFFF?style=for-the-badge&labelColor=111820" alt="Stone WPP" />

<br><br>

**Licença MIT** · Projeto independente, sem afiliação oficial com WhatsApp ou Meta.

<br>

<a href="https://stone-wpp.squareweb.app/"><img src="https://img.shields.io/badge/VER%20TODAS%20AS-DOCUMENTA%C3%87%C3%95ES-00BFFF?style=for-the-badge&labelColor=111820" alt="Ver documentação completa"></a>

**STONE WPP • Conecte. Desenvolva. Evolua.**

</div>

### Bloks / A2UI (experimental)

```js
await stone.sendBloksWidget(jid, { component: 'Column', children: [
  { component: 'Text', text: 'Teste de interface' },
  { component: 'Button', child: { component: 'Text', text: '+' }, action: { call: 'preview' } }
] }, { bodyText: 'Prévia', fallback: 'Teste de interface' })
```

A renderização e a entrega de eventos dependem do cliente receptor. O método não realiza ações de seguir canais automaticamente.



## 🎨 Temas do WhatsApp

A Stone WPP oferece suporte à alteração nativa de temas compartilhados do WhatsApp, com personalização das cores de fundo e das mensagens. A aplicação de temas azul e vermelho já foi confirmada no WhatsApp real, em grupo, por meio da integração com o TK Sticker.

### Aplicar tema

```js
await stone.setChatTheme(jid, {
  colorScheme: 'Royal-Blue',
  wallpaper: {
    type: 'solid',
    light: '#DCEBFC',
    dark: '#162C51',
    doodle: true
  }
})
```

### Restaurar tema padrão

```js
await stone.clearChatTheme(jid)
```

### Esquemas de cores disponíveis na biblioteca

| Identificador | Cor |
| --- | --- |
| `Royal-Blue` | Azul royal |
| `Pearl-Indigo` | Índigo perolado |
| `Dark-Cerulean` | Azul cerúleo escuro |
| `Tyrian-Purple` | Roxo |
| `Dune-Mono` | Areia |
| `Sunset-Orange` | Laranja |
| `Charcoal-Green` | Verde carvão |
| `Merino-Teal` | Turquesa |
| `Persian-Plum` | Ameixa |
| `Brown` | Marrom |
| `Cream` | Creme |
| `Emerald` | Esmeralda |
| `Lemon` | Limão |
| `Lime` | Verde-lima |
| `Pink` | Rosa |
| `Red` | Vermelho |
| `Sunrise-Orange` | Laranja amanhecer |
| `Warm-Yellow` | Amarelo |
| `Default` | Padrão |
| `WhatsApp-Green` | Verde WhatsApp |

Use o JID de uma conversa privada ou de um grupo. Para grupos, o número conectado precisa ser administrador. O fundo utiliza cores nativas, não imagens enviadas como mensagem. A apresentação e a disponibilidade de cada esquema podem variar conforme a versão do WhatsApp.

O retorno `serverAcknowledged` confirma a entrega ao servidor; não confirma a apresentação visual em todos os aparelhos. Os demais esquemas e clientes ainda não foram todos verificados em dispositivos reais.

Implementação: [`lib/Socket/themes.js`](lib/Socket/themes.js).

Testes: `npm run test:themes`.
