# Sistema de Multiplayer (WebSocket) — Visão Geral

Este documento descreve o funcionamento atual do sistema de multiplayer baseado em WebSockets no cliente Unity, com integração ao servidor (pasta `TrympServer/`). Ele resume o fluxo de mensagens, responsabilidades das classes e como objetos de jogo são sincronizados entre clientes.

## Arquitetura Geral

-   Cliente (Unity):
    -   `Packet`: leitura/escrita de dados binários no protocolo customizado.
    -   `PacketID`: enum com os tipos de mensagens.
    -   `ServerClient`: gerencia conexão WebSocket, filas, instância/estado de objetos e agendamento de ticks.
    -   `SyncObject`: classe base para objetos sincronizáveis; define o contrato de envio/recebimento.
    -   Exemplo: `TransformSync`: sincroniza posição/rotação e propriedades (cor/tamanho).
-   Servidor (TS/Node em `TrympServer/`):
    -   Recebe pacotes, distribui para sala/clients, define `TickRate` e atribui `ClientID`/`RegisterObjectID`.

## Conexão e filas

-   URL padrão: `ws://localhost:8080` (em `ServerClient.serverUrl`).
-   Conexão via `WebSocketSharp`.
-   Antes de conectar, pacotes são enfileirados; ao `OnOpen`, `isConnected = true` e a fila é drenada.
-   Recebimento (`OnMessage`) invoca `ProcessReceivedData(byte[])` para decodificar e distribuir.
-   `OnClose` limpa estado básico e objetos remotos.

## Protocolo de pacotes (PacketID)

-   `ClientID (10)`: servidor -> cliente; define `ServerClient.clientId` (string).
-   `InstantiateRemoteObject (11)`: solicita instanciar um prefab remoto com um `remoteId`.
-   `DeleteRemoteObject (12)`: solicita destruir um objeto remoto por id.
-   `RegisterObjectID (15)`: servidor confirma o registro de um objeto local e informa o id global (string).
-   `ObjectInstance (16)`: reservado (não utilizado no cliente atual).
-   `ObjectActive (17)`: ativa/desativa objetos remotos (byte 0/1).
-   `ObjectData (18)`: atualizações frequentes (estado “realtime” do objeto).
-   `ObjectProps (19)`: propriedades eventuais (eventos/alterações não por frame).
-   `TickRate (20)`: define a taxa de atualização do “room” em Hz (float).
-   `ChatMessage (21)`, `AudioData (22)`: reservados para comunicação.

### Formatos e tipos

-   string: Int16 de comprimento + bytes UTF-8.
-   float, int32: 4 bytes; int16: 2 bytes; byte: 1 byte. Little-endian (BitConverter padrão em .NET).
-   `Vector3`: 3 floats (x, y, z).
-   `Quaternion`: enviado/recebido como euler (x, y, z) — 3 floats.

## Fluxos principais

### 1) Registro de objeto local (nascimento do objeto local)

1. Um `SyncObject` local define `isLocal = true` e chama `StartCoroutine(initialize())` em `Awake()`.
2. `initialize()` espera conexão (`ServerClient.isConnected`) e +1s de “grace”.
3. O objeto entra em `ServerClient.localObjects` (chave = `GetInstanceID()`), envia `RegisterObjectID` com:
    - `instanceID` (int), `prefabIndex` (int16).
4. O servidor responde com `RegisterObjectID` contendo:
    - `instanceID` ecoado e `remoteId` (string global).
5. O cliente, ao processar (`handleForeground`), aplica `id` no objeto local e emite `InstantiateRemoteObject` para que outros clientes instanciem o mesmo `prefabIndex` com este `id`.

### 2) Instanciação remota

1. Ao receber `InstantiateRemoteObject(prefabId:int16, remoteId:string)`:
    - Valida o índice no `ServerObjectPrefabs.serverPrefabs`.
    - Marca o prefab com `isLocal = false` para suprimir auto-registro.
    - `Instantiate(prefab)` e configura `syncObject.id = remoteId` e `isLocal = false`.
    - Registra em `syncedObjects[remoteId]`.

### 3) Atualizações em “tick” (ObjectData)

-   O servidor define `TickRate` (Hz). O cliente agendam um loop de `OnTick` interno.
-   Cada `SyncObject` local chama `SyncUpdate()` (ex.: em `Start()`), que assina `ServerClient.OnTick`.
-   Em cada tick, `processSend()` monta um `Packet` `ObjectData` com:
    -   `id` (string) + payload definido em `beforeSend(Packet)` da subclasse.
-   Recebimento: `ServerClient` roteia `ObjectData` para `obj.processReceive(packet)`.
-   A subclasse aplica o estado em `onReceive(Packet)` (via fila `realtimeQueue`, processada em `LateUpdate`).

### 4) Propriedades eventuais (ObjectProps)

-   Para eventos ocasionais (cor, tamanho, etc.), chame `sendProps(byte propType, Action<Packet>)`.
-   Recebimento: `ServerClient` chama `obj.processProps(packet)`, e a subclasse trata em `onProps(Packet)` (fila `propsQueue`).

### 5) Ativar/Desativar

-   `OnEnable/OnDisable` nos objetos locais enviam `ObjectActive(id, byte ativo)`.
-   Remotos aplicam `SetActive` ao receber.

### 6) Destruição

-   `DeleteRemoteObject` remove/recicla objetos. Em locais, `destroySyncObject()` limpa `id` e reinicializa; em remotos, destrói o `GameObject`.

## Filas e thread-safety (Unity main thread)

-   `ServerClient.foregroundQueue`: pacotes que exigem API do Unity (instanciar, ativar, props) são processados no `Update()`.
-   `SyncObject.realtimeQueue/propsQueue`: aplicadas em `LateUpdate()` para manter ordem e evitar condições de corrida.

## Classe base: SyncObject (contrato)

-   `bool isLocal`, `string id`, `short prefabIndex`.
-   `canSend`: somente envia se local, conectado e com `id` válido.
-   Métodos a implementar:
    -   `beforeSend(Packet)`: serializa estado periódico (para `ObjectData`).
    -   `onReceive(Packet)`: aplica estado periódico recebido.
    -   `onProps(Packet)`: aplica propriedades eventuais.
-   Assinatura de tick: chamar `SyncUpdate()` (tipicamente em `Start()`).

## Exemplo: TransformSync

-   Envia, a cada tick, `position` (`Vector3`) e `rotation` como euler (`Quaternion` => 3 floats).
-   Recebe e aplica quando não é local.
-   Propriedades:
    -   `color` (byte 1): envia `Color` (4 floats), aplica em `renderer.material.color`.
    -   `size` (byte 2): envia `float` (escala uniforme), aplica em `transform.localScale`.
-   Controles (objeto local):
    -   Movimento (eixos `Horizontal`/`Vertical`): traduz em X/Z.
    -   R: randomiza cor e envia como prop.
    -   T: randomiza tamanho e envia como prop.

## ServerObjectPrefabs

-   ScriptableObject com array de `SyncObject`.
-   `OnValidate()` garante `prefabIndex` consistente e evita itens duplicados.
-   Prefabs remotos são marcados com `isLocal = false`.

## Considerações e pontos de atenção

-   `Packet` usa `BitConverter` (little-endian). Garanta o mesmo no servidor.
-   `writeQuaternion`/`readQuaternion` usam euler (3 floats). Para alta precisão ou evitar gimbal lock, considere serializar quaternion (4 floats) ou compactação.
-   `Packet` é um `MonoBehaviour` mas é instanciado via `new`. Como ele não depende do ciclo de vida Unity, poderia ser uma classe comum para clareza.
-   O agendamento de tick é clamped entre 1 e 240 Hz (`TickRate`). Subscrições são removidas em `OnDestroy`.
-   Leituras possuem validações (logs quando faltam bytes) para evitar `IndexOutOfRange`.

## Como criar um novo objeto sincronizado

1. Criar uma classe que herda de `SyncObject`.
2. Implementar `beforeSend`, `onReceive` e `onProps` conforme a necessidade.
3. Chamar `SyncUpdate()` (ex.: em `Start()`) para enviar `ObjectData` no tick.
4. Adicionar o prefab ao `ServerObjectPrefabs.serverPrefabs` (índice define `prefabIndex`).
5. Para um objeto controlado localmente, garantir `isLocal = true` no prefab/instância local.
6. Enviar mudanças pontuais com `sendProps(byte, Action<Packet>)`.

## Troubleshooting rápido

-   Nada acontece ao instanciar localmente:
    -   Verifique `ServerClient.isConnected`, `isLocal = true` e se o prefab está no `ServerObjectPrefabs`.
-   Objeto remoto não aparece:
    -   Cheque logs de `InstantiateRemoteObject` (índice inválido, prefab nulo, id duplicado).
-   Teleporte/atrito visual:
    -   Considere interpolação no lado remoto antes de aplicar posição/rotação.
-   Props não aplicam:
    -   Confirme `propType` e a ordem/forma dos dados escritos/lidos.

---

Este documento cobre o estado atual do cliente. Ajustes no servidor podem influenciar a ordem e o conteúdo dos pacotes, mas o contrato acima reflete o uso esperado pelo código em `Assets/scripts/engine/` e `ObjectSync/`.
