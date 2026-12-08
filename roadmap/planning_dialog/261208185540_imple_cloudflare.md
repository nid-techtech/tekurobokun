# tekurobokun 実装計画（バックエンドをCloudflareに移す版）

対象：`roadmap/specs/tekurobokun_SPEC_v10.md`（プランアセット v10、System 3.0.0。v8からの変更は`development/261208172543_change_cloudflare.md`、v9からの変更（機体のCPUの型番の訂正だけ）は`development/261208185216_change_cpu_model.md`。v8までの設計は`archived/261121065021_imple_no_drive.md`、v5までは`archived/261114070529_imple_exhibition.md`）。v8（OSC版2.0.0）の実装の上に積む。

## 1. 方針

- 目標は、OSC版2.0.0（Phase 12。v8の構成のまま出す）と、System 3.0.0（Phase 19）。Phase 1〜5はv5、Phase 6〜10はv6〜v8で完了済み。Phase 12は2.0.0のリリースだけで、この文書の2節以降はPhase 13以降の設計
- **動かす場所だけを替える**：会話の振る舞い（入力元、登録、質問のループの防止、履歴の区切り、禁止語、文単位の音声合成）の中身はv8のまま使い、外側の受け口（Bunの`Bun.serve`）と外部サービスの実装を、Cloudflare（Workers・Durable Objects・Workers AI・Containers）とClaude APIに替える。実行環境に依存する処理（時刻・保存・乱数・`fetch`）は注入の形にする（Phase 13）
- 会話が通る最小の形から順に積む。Phase 13の終わりで、スタブだけの全体が`wrangler dev`で動き、Phase 14で外部サービスを本物にする。以降のPhaseも、終わりで開発機で動かして確かめられる
- **スタブ**：音声認識・LLM（Web検索を含む）・声は、すべてスタブの実装を持つ。APIキーなしで、開発機の`wrangler dev`だけで全体を動かせる。開発機では、声をローカルのVOICEVOX ENGINEにも向けられる
- **実機**：機体（Core m7、カメラ・マイク・スピーカー、Arduinoと履帯）とタブレット・スマホ。Phase 17までは、開発機の`wrangler dev`をLANで待ち受け、`publicUrl`をLANのアドレスにして登録する。Phase 18で本番（`https://tekuroboapi.nid-techtech.com`）につなぐ。バックエンドPCとランチャーは使わない（自宅のバックエンドPCでの作業はなくなる）
- **費用のかかる操作**：比較スクリプトは実際のAPIを呼ぶため、呼ぶ回数と費用の見積もりを示し、ユーザーの承認を受けてから流す。`wrangler deploy`・Secrets・Access・DNSの操作はユーザーが行う
- 変わりうる情報（Wrangler・Durable Objects・Containers・Workers AIのAPI、Claude APIのツールの版とSDK）は、着手時に、インストール済みの版と公式ドキュメントで確かめてから使う。SPEC v9の4節の「着手時に確かめる」の項目は、その項目を実装するタスクで確かめ、結果を実施メモに残す
- 正本：振る舞いはスペックシート、構成と会話1回の流れは`tekurobokun_system_const_v10.html`、値は`packages/theme/tokens.css`（`specs/`の写し）、画面構成は画面ごとのモック（`tekurobokun_mock_S01_v10.html`・`_S02_v10`・`_S03_v10`）、文言は`packages/i18n`の原文の辞書（移した時点で正本）
- モックの文言は、その画面を実装する項目で辞書へ移す（未使用キーの検査があるため、先にまとめて移さない）

Phaseの一覧

- Phase 1〜10：完了済み（Phase 9は走行をv8でスコープ外にして廃止、Phase 10の残りはv9で廃止）
- Phase 11：v9で廃止（会場と同じ条件での通しはPhase 18）
- Phase 12：公開の準備（OSC版2.0.0。バージョンの振り直し）
- Phase 13：Workersへの土台（protocol v9、実行環境の切り出し、`Worker`と`RobotHub`、管理用APIとAccess、接続先の変更、Bunの受け口をなくす）
- Phase 14：クラウドの外部サービス（Workers AIの音声認識、Claude APIとWeb検索、出典の行、Containersの声、`ServiceHealth`、比較スクリプト）
- Phase 15：話しかけられたときだけ返事をする（`AddresseeGate`、聞き流しの行、混ぜた台本）
- Phase 16：走行と身振り（v7のPhase 9を戻す、`GesturePlayer`、Hardwareのリポジトリ）
- Phase 17：管理ページ（`apps/admin`、S03a〜S03e、ランチャーをなくす）
- Phase 18：本番への切り替えと、会場と同じ条件での通し
- Phase 19：公開の準備（System 3.0.0）

## 2. リポジトリ構成

```
tekurobokun/
├─ apps/
│  ├─ backend/   Cloudflare Worker（wrangler.jsonc）
│  │  ├─ src/core/      実行環境に依存しない会話の中身（session・dialogue・filter・device auth・input sources・log・addressee）
│  │  ├─ src/worker/    Workerの入口、RobotHub（Durable Object）、SQLiteの保存の実装、AccessのJWTの確認
│  │  ├─ src/services/  外部サービスの実装（Workers AI・Claude API・VOICEVOXのコンテナ）とスタブ
│  │  └─ containers/voicevox/  VOICEVOX ENGINEのコンテナの定義（Dockerfile）
│  ├─ console/   console（素のTypeScript＋Vite。PWA。Workersの静的配信）
│  ├─ admin/     管理ページ（素のTypeScript＋Vite。Workersの`/admin`で静的配信）。新規（Phase 17）
│  └─ robot/     機体アプリ（Tauri 2.12以降＋TypeScript＋Vite＋p5.js）
├─ packages/
│  ├─ protocol/  WebSocketのメッセージ・管理用APIの型・検証関数・PROTOCOL_VERSION
│  ├─ i18n/      Paraglide JS 2の辞書（原文：ja）と疑似ロケール
│  └─ theme/     tokens.cssとフォント
├─ config/       人格プロンプト、判定の基準と身振りの指示、禁止語・決まり文句・名前の一覧（*.default.*をGitで管理し、*.local.*で上書き）
├─ data/         音声認識の比較の録音（`data/stt_bench/`）（Git管理外）
├─ logs/         比較スクリプトの結果（`logs/bench/`）
├─ scripts/      checkコマンドの検査、比較スクリプト（対話・音声認識）、開発用の管理CLI、backendの設定の生成
├─ docs/
└─ roadmap/
```

- `apps/launcher`は、管理ページができた時点（Phase 17）で、`config/launcher.default.json`・アイコンの生成の対象・タスクスケジューラのスクリプトとともに消す
- Bunの`Server`・起動の入口・`--stub`・ファイルへの保存（`data/devices.json`・`data/usage.json`・`logs/*.jsonl`）は、Phase 13で消す。v8の外部サービスの実装（llama-server・`whisper-server`・Tavily）は、Phase 14で置き換えるときに消す（それまでは比較スクリプトとともにcheckコマンドが通る形で残す）
- 秘密の値（`ANTHROPIC_API_KEY`）は、本番はWorkersのSecrets、開発機は`apps/backend/.dev.vars`（Git管理外）に置く。リポジトリ・機体・consoleには置かない
- `config/`の文章と一覧（人格プロンプト、判定の基準と身振りの指示、禁止語、決まり文句、名前の一覧）は、Workerがファイルを読めないため、`wrangler dev`・`wrangler deploy`の前にスクリプトで`*.default.*`と`*.local.*`を合わせたモジュールを生成して、Workerに同梱する（生成物はGit管理外）。数や切り替えの設定は`wrangler.jsonc`の`vars`に置く（6節）

## 3. コンポーネントの責務

v8から中身を変えないもの（`ConversationSession`の会話の進め方、`InputSourceRegistry`、`DeviceAuth`、`ContentFilter`、console の`ViewportFit`・`PromptInput`・`FullNotice`・`PairForm`、機体の`FacialEngine`・`IdleAnimator`・`AudioPlayer`・`CaptionOverlay`・`PairingScanner`・`VoiceCapture`の検出部）は、v8のimple（`archived/261121065021_imple_no_drive.md`）の3節のとおり。以下は足すもの・変えるもの。

### apps/backend

- **実行環境の注入（Phase 13）**：`src/core/`の各モジュールは、`Clock`（現在時刻）、保存（`DeviceStore`・`UsageStore`・`LogStore`）、`Random`（`crypto.getRandomValues`）、外部サービスのインターフェース（4節）だけに依存する。Bun・Workersのどちらの型にも依存しない。テストはメモリの実装で動かす
- `Worker`（入口）：要求を振り分ける
  - `/ws`：機体・consoleのWebSocket。`RobotHub`へ渡す
  - `/admin/api/*`・`/admin/events`：管理用API。AccessのJWT（`Cf-Access-Jwt-Assertion`）を、チームの公開鍵で検証し、`aud`を確かめてから`RobotHub`へ渡す。`vars`の`access.enabled`が`false`のときだけ検証を外す（`wrangler dev`用。本番では`true`）。ヘッダーの名前と検証の手順は着手時に公式ドキュメントで確かめる
  - `/admin/*`のそれ以外：管理ページの静的ファイル（Accessはパス全体に掛かる）
  - それ以外：consoleの静的ファイル（`start_url`は相対のまま）
- `RobotHub`（Durable Object、SQLiteストレージ）：1つだけ作る（名前は固定）。v8の`Server`の役割を引き継ぐ
  - WebSocket Hibernation APIで接続を受ける。接続ごとの端末の情報（`id`・役割・名前・登録済みか）は、接続に添付して持ち、休止から戻ったら読み直す。管理ページの`/admin/events`も同じ仕組みでつなぐ（タグで区別する）
  - `ConversationSession`・`InputSourceRegistry`・`DeviceAuth`・`ConversationLog`・`ServiceHealth`を、SQLiteの保存の上で動かす。入力元・マイクの一時停止・身振りの停止・LLMに渡す履歴は、SQLiteにも書き、休止から戻ったときに読み直す（休止は会話の途中には起きない）
  - タイマーは、Durable Objectのalarmを1つにまとめて使う（次に来るものから順に：無音での履歴の区切り、登録コードの期限、会話ログの古い行の削除（1日1回））
  - 接続元の見分けは`CF-Connecting-IP`ヘッダー（失敗の制限。v8と同じ）
- `SpeechRecognizer`：WAV→文字。`WorkersAiSpeechRecognizer`と`StubSpeechRecognizer`
  - `WorkersAiSpeechRecognizer`：`env.AI.run("@cf/openai/whisper-large-v3-turbo", …)`。言語は`ja`に固定し、`vad_filter`を有効にする。入力の形（base64か配列か）と応答の項目（区切りごとの確からしさ）は着手時に確かめる
  - 捨てる結果（理由は`empty`・`low_logprob`・`hallucination`）：v8と同じ考え方。応答に区切りごとの`avg_logprob`に当たる値があれば、すべての区切りがしきい値を下回ったら`low_logprob`。なければ`low_logprob`を使わず、決まり文句の一覧（全体の一致）と音声の長さ（`stt.minDurationMs`より短い発話を捨てる）で代える（SPEC v9の9節）。捨てた数は、理由とともにWorkerのログに出す（会話ログには残さない）
- `DialogueEngine`：`ClaudeDialogueEngine`と`StubDialogueEngine`。1回の問い合わせで、検索するかどうか・検索・返事までを行う（v8の2回目の問い合わせはなくす）
  - 公式SDK`@anthropic-ai/sdk`でMessages APIをストリーミングで呼ぶ。モデルのIDとeffortは`vars`（初期値`claude-haiku-5-5`、`low`）
  - ツール：自前の`respond`（`strict: true`。入力のスキーマは`{reply: boolean, say: string, emotion: Emotion, gesture: Gesture}`）と、`web_search`（`max_uses: 1`、`user_location`は日本、`allowed_callers: ["direct"]`）。`tool_choice`で`respond`を必ず呼ばせられるか（`web_search`と両立するか）は着手時に確かめる。返事の形式は、JSONの出力形式の指定（`output_config.format`）にしない（Web検索の出典と併用できないため）
  - 今月の検索回数が上限（`search.monthlyLimit`、初期値1,000）に達していたら、`web_search`を渡さない
  - ストリーミングで、`server_tool_use`（`web_search`）の開始と検索語を受けた時点で、`onSearchStarted(query)`を呼ぶ（`ConversationSession`が前置きを話させ、`searching`にする）。`web_search_tool_result`から結果のページ名とURLを取り出し、出典とする（`respond`の入力には出典が付かないため、結果のうち先頭の`search.citationCount`件（初期値3）を出す。返事の文に付いた出典を使えるかは着手時に確かめる）。検索の失敗（エラー、時間切れ）は、`ok: false`として扱い、検索なしで答えさせる（失敗したときの応答の形は着手時に確かめる）
  - `respond`を呼ばずに終わった・値が範囲外のとき：本文を`say`、`emotion`を`neutral`、`gesture`を`none`、`reply`を`true`（v8と同じ考え方）
  - `usage`から、入力・出力のトークン数と`server_tool_use.web_search_requests`を数え、`UsageStore`に月ごとに足す（月はJST）
  - 人格プロンプトは、`persona_self`（自己認識の事実）→`persona`→判定の基準（`judge`のとき）→身振りの指示→（`antiLoop`のとき）質問のループを防ぐ指示、の順に組み立てる。変わらない部分（`persona_self`・`persona`・判定の基準・身振りの指示）をプロンプトキャッシュに載せ、変わる部分（質問のループを防ぐ指示）はキャッシュの後ろに置く
  - スタブは、入力の文に含まれる語で、検索あり・検索の失敗・聞き流し・各身振りの返事を選べるようにする（開発機での確かめのため）
- `AddresseeGate`（新規、Phase 15）：機体のマイクの発言を「必ず返事をする」かどうか決める
  - 名前の一覧（`config/addressee_names.default.json`。表記ゆれを含む）のどれかを発言が含めば`name`
  - テクロボくんが最後に話し終えた（最後の文の`playback_done`）時刻から`addressee.conversationMs`（初期値20秒）以内なら`conversation`
  - どちらでもなければ`null`（Claudeに判定させる。`DialogueEngine`に`judge: true`を渡す）
  - consoleからの入力は判定しない（必ず返事をする）
  - 将来のカメラによる顔の検出は、ここの入力として足せる形にする（この版では作らない）
- `TtsEngine`：`VoicevoxContainerTts`・`VoicevoxHttpTts`（開発機のローカルのエンジン）・`StubTts`
  - `VoicevoxContainerTts`：Containersのクラス（`apps/backend/containers/voicevox/`のDockerfile。VOICEVOX ENGINE 0.25.2のCPU版のイメージ）を通して`/audio_query`・`/synthesis`を呼ぶ。インスタンスは`standard-3`から始め、休止までの時間は`tts.sleepAfter`。`wake()`はコンテナを起こし、`/version`が応答するまで待つ。状態（`running`・`starting`・`sleeping`）の取り方は着手時に確かめる
  - 起こすのは、機体の接続時と、管理用APIの「ttsを起こす」。起きるまでに来た発言は、機体を考え中の顔にして待たせる
  - 前置き（検索の開始で話す定型の文）の声は、コンテナが起きたときに合成してSQLiteに持ち、話者・一覧が変わったら作り直す
- `ServiceHealth`：v8の`health`を広げる。`stt`・`llm`・`search`・`tts`の状態を、呼んだ結果（成功・失敗・時間切れ）から決め、変わったら`status`と`/admin/events`で知らせる。失敗のあとは、次の呼び出しの成功で戻す（定期的な確かめの呼び出しはしない。費用がかかるため）。ランチャーのハートビートと正副の切り替えはなくす
- `ConversationLog`：SQLiteの表に1行ずつ足す（7節）。`retention.days`（初期値90）より古い行を、alarmで1日1回消す。管理用APIでJSON Linesに書き出す
- `AdminApi`：4節の一覧。Workerを通ってAccessの確認が済んだ要求だけを受ける。機体・consoleのトークンでは呼べない
- `OperatorConsole`：なくす（Workersに標準入力がないため）。開発用のCLI（`scripts/admin.ts`）が管理用APIを呼ぶ

### apps/console

- `Link`：`hello`で`protocol`（`PROTOCOL_VERSION`）を送る。`protocol_mismatch`を受けたらS01f（つながらない）にし、再接続を止める（版の食い違いは再接続で直らないため）
- `LogView`：検索の行の下に、出典の行（ページ名とドメイン）を足す（S01h）。聞き流した発言の行（薄い色、`(聞き流し)`）を足す（S01h）
- 配信元はWorkersの静的配信。オリジン（`https://tekuroboapi.nid-techtech.com`）は変わらないため、PWAは入れ直さずに使える見込み（Phase 18で確かめる）

### apps/robot

- `RobotLink`：接続先をWorkersのURL（WSS。QRの`{publicUrl}/pair#…`から取る。開発機は`wrangler dev`のLANのアドレス）にし、`hello`で`protocol`を送る。`protocol_mismatch`でS02e（眠っている顔）にし、再接続を止める
- `InputRouter`：keyup・ウィンドウのblur・自動リピートの無視を足し、押されているキーの集合を持つ（v7。v8で外したものを戻す）
- `DriveStateMachine`：押している間だけ動く方式（最後に押したキーを優先、離したらまだ押しているキーに戻る）。入力元は、キー操作と`GesturePlayer`。キー操作を優先する
- `DriveController`・`DriveOutput`（`SerialDriveOutput`・`RecordingDriveOutput`）・`SerialLink`（Rust）：v7の設計のまま配線する（コマンドの設定、周期送信80ms、ポートの自動選択、書き込みの失敗での切断の検知、blur・切断・停止で`0,0`を送って周期送信を止める）。シリアルの形式は`"L,R\n"`（`serial: 1`。Hardwareのリポジトリに書く）
- `GesturePlayer`（新規、Phase 16）：`gesture`の種類を、旋回の並びに変えて`DriveStateMachine`に渡す
  - `shake`：右→左→右へ戻る（左右に振って元の向き）。`look_left`：左→戻る。`look_right`：右→戻る。行きと帰りは同じ時間・同じ速さ
  - 1回の旋回は`gesture.turnMs`（初期値250ms）・`gesture.speed`（初期値30）。合計は`gesture.maxTotalMs`（初期値1.5秒）で打ち切り、`0,0`で止める
  - 返事の最初の文を話し始めるとき（最初の`speech`の再生の開始）に1回だけ動かす
  - キーが押されたら身振りをやめてキー操作に従う。キー操作のあと`gesture.keyCooldownMs`（初期値3秒）は身振りをしない
  - `status.gestureEnabled`が`false`、または`drive.enabled`が`false`のときは無視する
- `VoiceCapture`：聞く条件に「走行・身振りで動いていない（止まってから`drive.micResumeMs`の間も含む）」を足す（v7）
- `DebugHUD`：走行の状態（キー・身振り）とシリアルの接続状態を足す（v7）

### apps/admin（新規、Phase 17）

- `AdminClient`：管理用APIの呼び出し（`fetch`。Accessの認証はブラウザのクッキーで通る）と、`/admin/events`の購読（切れたら1秒から5秒まで間隔を広げて再接続。ランチャーの`admin_client.ts`の考え方を移す）。Accessの認証が切れたら（401・ログインページへのリダイレクト）、ページを読み直してAccessのログインへ進める
- `AdminView`：ランチャーの`view.ts`・`format.ts`を移す。サービスの行は状態の表示だけにし、起動・停止のボタンと［すべて起動］をなくす。ttsが休止なら［声を起こす］を出す。行は「印・名前・状態」と「詳細・ボタン」の2段（S03a）。390幅が基準で、1280幅以上は2列
- 登録コードの面：ランチャーの`qr.ts`（`zxing-wasm/writer`）を移す。QRはテーマに関係なく白地に黒。拡大はスマホの画面いっぱい（S03e）
- 帯：機体がつながっていない（S03c）、応答しないサービスがある（S03d）
- 会話ログの面：件数と［書き出す］（`GET /admin/api/logs.jsonl`をファイルとして保存）

### packages

- `protocol`：`PROTOCOL_VERSION`と、v9のメッセージ・管理用APIの型、`parseClientMessage`・`parseServerMessage`・`parseAdminEvent`
- `i18n`：adminも参照する。`launcher.*`はPhase 17で、使うものを`admin.*`へ移して残りを消す
- `theme`：adminも`tokens.css`を読み込む

## 4. インターフェース定義

### WebSocketのメッセージ（packages/protocol）

v8からの差分だけを書く。v8のメッセージとの互換は保たない（機体・console・管理ページ・`RobotHub`を同時に更新する）。この版を`PROTOCOL_VERSION = 1`とし、以後、形を壊す変更のたびに上げる。

```ts
export const PROTOCOL_VERSION = 1;
type SessionState = "idle" | "listening" | "judging" | "thinking" | "searching" | "speaking";
type Gesture = "none" | "shake" | "look_left" | "look_right";
type TtsState = "running" | "starting" | "sleeping" | "down";
type Health = { stt: boolean; llm: boolean; search: boolean; tts: TtsState; robot: boolean };
type Citation = { title: string; url: string };
type Turn = { id: string; at: string; source: InputSource; via: "mic" | "text"; text: string;
              ignored?: true;                                    // 聞き流した発言
              reply?: { say: string; emotion: Emotion; gesture: Gesture; thinkingMs: number };
              search?: { query: string; preSay: string; searchMs: number | null; ok: boolean | null;
                         citations: Citation[] } };

// console・robot → RobotHub
{ type: "hello"; protocol: number; role: "console"; device: string; token: string | null }
{ type: "hello"; protocol: number; role: "robot"; token: string | null }

// RobotHub → 接続元のみ
{ type: "protocol_mismatch"; expected: number }               // 送ったあと切断する

// RobotHub → console・robot
{ type: "status"; session: SessionState; inputSource: InputSource; micPaused: boolean;
  gestureEnabled: boolean; health: Health }
{ type: "turn_search_done"; turnId: string; searchMs: number; ok: boolean; citations: Citation[] }
{ type: "turn_ignored"; turnId: string }
// turn_replied は reply.gesture を含む。welcome・turn_started・turn_search_started・speech・
// history_cleared・pair・paired・pair_failed・auth_required・listening・voice はv8のまま
```

- 機体の表示状態：v8に加えて、`judging`は`IDLE`（S02a。判定の間は待機のまま）、`health.tts`が`starting`・`sleeping`の間に発言を受けたら`LOADING`（S02d）、`down`は`SLEEP`（S02e）。`health`の`stt`（入力元が`robot`のとき）・`llm`が`false`なら`SLEEP`。`search`が`false`でも`SLEEP`にしない（検索なしで答えるため）
- consoleの表示：`judging`はS01hの状態行を待機と同じ文言にする（モックに判定中の表示がないため）。`turn_ignored`を受けたら、その発言の行を聞き流しの見た目にする。S01fの判定はv8と同じ（`health`の`llm`・`stt`と、`tts`が`down`）
- `stt`・`llm`・`tts`の判定に使う項目の扱いは、v8と同じ（`stt`は入力元が`robot`のときだけ）

### 管理用API（Accessで守るパス。packages/protocolに型）

```
GET    /admin/api/status        → { session, inputSource, micPaused, gestureEnabled, health,
                                     usage: { month: "YYYY-MM", searchCount, inputTokens, outputTokens },
                                     logCount, devices: Device[], publicUrl, robotConnected }
POST   /admin/api/pairing-codes → { code, expiresAt, qr: "{publicUrl}/pair#{code}" }
DELETE /admin/api/devices/{id}  → 204（トークンを無効にし、その接続を切る）
PUT    /admin/api/input-source  { source }
PUT    /admin/api/mic           { paused: boolean }
PUT    /admin/api/gesture       { enabled: boolean }
POST   /admin/api/reset         （LLMに渡す履歴を消し、区切りの行を出す）
POST   /admin/api/tts/wake      → 202
GET    /admin/api/logs.jsonl    → 会話ログ（保存している全期間。?from=YYYY-MM-DD&to=YYYY-MM-DD で絞れる）
WS     /admin/events            → { type: "status", ... } | { type: "event", at, kind, detail }
       kind: "robot_connected" | "robot_disconnected" | "paired" | "unpaired" | "reset" | "input_source"
           | "mic" | "gesture" | "tts_starting" | "tts_running" | "service_down" | "service_up"
type Device = { id: string; role: "robot" | "console"; name: string; registeredAt: string; connected: boolean }
```

- v8の`PUT /admin/llm-model`と`llm_timeout`はなくす
- 開発用のCLI（`bun run admin {status|pair|exchange|devices|revoke|source|mic|gesture|reset|wake|logs}`）が同じAPIを呼ぶ。本番に向けるときは、Accessのサービストークンを環境変数で渡す（作り方は`CONTRIBUTING.md`。使うかどうかはPhase 18で決める）

### backendの内部

```ts
interface SpeechRecognizer {
  recognize(wav: Uint8Array): Promise<{ text: string; ms: number }>;   // 捨てた結果は text: ""。失敗はthrow
}
interface DialogueEngine {
  reply(input: { history: Turn[]; text: string; antiLoop: boolean; judge: boolean; allowSearch: boolean },
        on: { searchStarted(query: string): void }):
    Promise<{ reply: boolean; say: string; emotion: Emotion; gesture: Gesture; raw: string | null;
              search: { query: string; ok: boolean; citations: Citation[]; ms: number } | null;
              usage: { inputTokens: number; outputTokens: number; searches: number };
              model: string; thinkingMs: number }>;
}
interface TtsEngine {
  synthesize(text: string): Promise<Uint8Array>;
  wake(): Promise<void>;
  state(): TtsState;
}
interface AddresseeGate {
  decide(text: string, now: number, lastSpokeEndAt: number | null): "name" | "conversation" | null;
}
interface Clock { now(): number }
interface DeviceStore { list(): Device[]; put(d: StoredDevice): void; revoke(id: string, at: string): void }
interface UsageStore { get(month: string): Usage; add(month: string, delta: Partial<Usage>): void }
interface LogStore { append(e: LogEntry | ClearEntry): void; count(): number; export(from?: string, to?: string): Iterable<string>; deleteBefore(at: string): number }
```

- `judge`が`false`のとき（必ず返事をする発言、consoleからの入力）は、判定の基準を渡さず、返事の`reply`は無視して`true`として扱う
- 検索の失敗は、`search.ok: false`で返し、`DialogueEngine`の中で検索なしの返事まで進める（v8の「結果なしで2回目」に当たる）
- `antiLoop`：v8と同じ（直近の返事が続けて`dialogue.questionLoopThreshold`回以上、質問で終わっていたら`true`）。聞き流した発言は数えない

## 5. 会話の状態遷移

v8の状態遷移（`archived/261121065021_imple_no_drive.md`の5節）に、次を足す・変える。

- `idle`・`listening` →（入力元の`robot`から`voice`）→ 音声認識。結果が空なら`idle`へ戻る（記録しない）
- 発言の文字を得たら：禁止語の検査（当たれば定型の返事で`speaking`）→ `AddresseeGate`
  - `name`・`conversation`（必ず返事をする）、またはconsoleからの入力 → `thinking`（`judge: false`）
  - `null` → `judging`（`judge: true`。機体の顔は待機のまま）
- `judging`・`thinking`の問い合わせの途中で：
  - 検索が始まった（`searchStarted`）→ `searching`：前置きの声を機体へ送り、`turn_search_started`を配信する。返事がそろい、前置きの再生が終わったら（機体がないときは返事がそろったら）`speaking`
  - `judging`で`reply: true`の返事がそろった → `speaking`（検索しなかった場合）
  - `reply: false` → `idle`。`turn_ignored`を配信し、会話ログに`ignored: true`で残す。LLMに渡す履歴には発言だけを入れる（返事なし）。無音での履歴の区切りの時計は、進め直さない
- 声のコンテナが`sleeping`・`starting`のときに返事の声が要る → 起こして待つ（その間、機体は`LOADING`）。`tts.wakeTimeoutMs`を過ぎたら`health.tts`を`down`にし、返事は字幕だけで出す（v8の「VOICEVOXが応答しない」と同じ扱い）
- `speaking`：最初の`speech`の再生の開始で、機体の`GesturePlayer`が`gesture`を1回動かす。最後の文の`playback_done`で`idle`にし、その時刻を`lastSpokeEndAt`として覚える（会話中の判定に使う）
- 履歴の区切り：v8と同じ（`session.idleResetMs`。初期値90秒）。時計は、最後の返事が終わった時刻から数える
- LLMに渡す履歴で、聞き流した発言が続くとき、Messages APIの役割（`user`が続く）の扱いは、着手時に確かめる（まとめて1つの`user`にするか、そのまま送れるか）

## 6. 設定

### wrangler.jsonc（`apps/backend/`）

- 名前`tekurobokun`、Durable Object`RobotHub`（SQLite）のmigrations、Workers AIのバインディング、VOICEVOXのコンテナ、静的配信（consoleと管理ページ）。本番のカスタムドメイン`tekuroboapi.nid-techtech.com`（Phase 18）
- `vars`（秘密でない設定。v8の`config/backend.default.json`から移す）
  - `publicUrl`（QRに入れる公開URL。開発機は`http://{LANのIP}:8787`）
  - `inputSources.consoles`（`["tablet", "phone"]`）、`inputSources.active`（既定`robot`）
  - `pairing`：`codeTtlMs`（60000）、`maxFailures`（5）、`failureWindowMs`（60000）、`lockMs`（300000）
  - `stt`：`provider`（`workers_ai`・`stub`）、`timeoutMs`、`logprobThreshold`（使えれば）、`minDurationMs`
  - `llm`：`provider`（`claude`・`stub`）、`model`（`claude-haiku-5-5`）、`effort`（`low`）、`maxTokens`、`timeoutMs`
  - `search`：`enabled`、`monthlyLimit`（1000）、`citationCount`（3）、`allowedCallers`（`direct`）
  - `tts`：`provider`（`container`・`http`・`stub`）、`httpUrl`（開発機のローカルのエンジン）、`speaker`（74）、`sleepAfter`、`wakeTimeoutMs`
  - `dialogue.questionLoopThreshold`（2）、`session.idleResetMs`（90000）、`addressee.conversationMs`（20000）
  - `retention.days`（90）
  - `access`：`enabled`、`teamDomain`、`aud`
- Secrets：`ANTHROPIC_API_KEY`（本番は`wrangler secret put`、開発機は`.dev.vars`）
- `vars`の大きさの上限と、`wrangler dev`で一部を上書きする方法（`.dev.vars`か`--var`か）は、着手時に確かめる

### config/（Workerに同梱する文章と一覧）

- `persona.md`・`persona_self.md`：人格と自己認識の事実（ユーザーが書く。v8のまま。Phase 14でClaude向けに書き直すかを決める）
- `dialogue_rules.default.md`（新規）：判定の基準（Phase 15）と、身振りを使う場面の指示（Phase 16）。`*.local.md`で上書きできる
- `addressee_names.default.json`（新規）：名前の一覧（「テクロボくん」「テクロボ」と音声認識の表記ゆれ）
- `filter.default.json`・`filter.local.json`：禁止語（v8のまま）
- `stt_hallucinations.default.json`：捨てる決まり文句の一覧（v8の`stt.whisper.hallucinations`から移す）
- `search_presays.default.json`：検索の前置きの一覧（v8の設定から移す）
- `scripts/gen_backend_config.ts`が、`*.default.*`と`*.local.*`を合わせたモジュールを`apps/backend/src/generated/`に作る（Git管理外）。`wrangler dev`・`wrangler deploy`の前に自動で走らせる

### 機体（`apps/robot/src/config/config.default.json`）

- `voice`・`pairing`・`backend`：v8のまま
- `drive`（v7を戻す）：`enabled`（既定`false`）、`port`（空なら自動）、`speed`・`turnSpeed`、`sendIntervalMs`（80）、`micResumeMs`
- `gesture`（新規）：`turnMs`（250）、`speed`（30）、`maxTotalMs`（1500）、`keyCooldownMs`（3000）

### なくすもの

- `config/backend.default.json`・`backend.local.json`（Phase 13で`vars`へ）、`config/launcher.default.json`（Phase 17）、`config/bench.default.json`の`whisper-server`・llama-serverの項目（Phase 14）

## 7. データモデル

### SQLiteの表（`RobotHub`）

- `devices`：`id`・`role`・`name`・`token_hash`・`registered_at`・`revoked_at`（v8の`data/devices.json`と同じ項目。トークンそのものは保存しない）
- `usage`：`month`（`YYYY-MM`、JST）・`search_count`・`input_tokens`・`output_tokens`
- `logs`：`seq`（連番）・`at`・`kind`・`body`（JSON）。`at`に索引
- `state`：入力元・マイクの一時停止・身振りの停止・LLMに渡す履歴・`lastSpokeEndAt`（休止から戻るため）
- `presay_audio`：前置きの文・話者・WAV
- 端末のトークンはv8のファイルから移さない（v9で全端末を登録し直す）

### 会話ログ

v8の項目（`archived/261121065021_imple_no_drive.md`の7節）から、次を変える。

```ts
type LogEntry = {
  kind: "turn";
  at: string; source: InputSource; via: "mic" | "text"; input: string;
  stt: { ms: number } | null;
  thinkingMs: number | null;                 // 問い合わせ1回の時間（検索を含む）
  raw: string | null;                        // respondの入力（JSON）か本文
  search: { query: string; ms: number | null; urls: string[]; ok: boolean } | null;
  model: string | null;                      // モデルのID（v8の "main" | "sub" を置き換える）
  usage: { inputTokens: number; outputTokens: number; searches: number } | null;   // 新規
  addressee: { rule: "name" | "conversation" | "console" | "claude"; reply: boolean };  // 新規
  antiLoop: boolean;
  say: string | null; emotion: Emotion | null; gesture: Gesture | null;            // gestureは新規
  filtered: "none" | "input" | "output";
  error: "llm_unavailable" | "stt_unavailable" | "tts_unavailable" | null;
};
type ClearEntry = { kind: "history_cleared"; at: string; reason: "idle" | "manual" };
```

- v8の`rawFirst`（1回目の生の出力）はなくす（問い合わせが1回になるため）
- 書き出しは1行1件のJSON Lines（`at`の昇順）

### 動きで見るデータの増え方

来場者のAさん・Bさん（機体のマイク）と、スタッフのスマホ（`phone`）を例にする。

1. `wrangler deploy`のあと、だれもつないでいない → 何も変わらない（`RobotHub`はまだ作られていない）
2. スタッフがスマホで`/admin`を開き、Accessでログインする → 何も変わらない。管理ページが`/admin/events`につながる
3. スタッフが登録コードを出し、機体がQRを読む → `devices`に1行増える（`role: "robot"`）。`/admin/events`に`paired`。機体の接続で声のコンテナを起こす（`tts_starting`→`tts_running`）
4. 同じ手順で、スマホにコードを文字で入れる → `devices`に1行増える（`role: "console"`、`name: "phone"`）
5. Aさんが「テクロボくん、東京タワーの高さは？」と話す → 名前を含むので`name`。`thinking`→Claudeが検索を始め、前置きを話して`searching`→返事 → `logs`に1行増える（`addressee.rule: "name"`、`search.urls`、`usage`）。`usage`の`search_count`が1、トークン数も増える
6. Aさんの返事のあと10秒で「じゃあスカイツリーは？」→ `conversation`で返事。`logs`に1行
7. AさんとBさんが「次どこ行く？」と話す（返事から1分後）→ `null`で`judging`。Claudeが`reply: false` → `logs`に1行（`addressee.rule: "claude"`、`reply: false`、`say: null`）。consoleに`(聞き流し)`の行。`usage`のトークン数は増える
8. 90秒だれも話さない → `logs`に`history_cleared`（`reason: "idle"`）が1行。7の聞き流しの発言は、時計を進め直さない
9. 声のコンテナが休止したあと、Bさんが話しかける → 起きるまで考え中の顔。`logs`は返事の時点で1行
10. スタッフが管理ページで身振りを止める → `state`の身振りの停止が変わる。`logs`は変わらない
11. スタッフが会話ログを書き出す → 何も変わらない（読むだけ）
12. 91日後 → alarmで、90日より古い`logs`の行が消える
13. スマホをなくしたので、管理ページで登録を解除する → `devices`のその行に`revoked_at`が入る。スマホの接続は切れ、S01iになる

- 削除：会話ログは`retention.days`を過ぎると自動で消える（v9）。端末の行は無効化しても残す
- 修正：書いた行は書き換えない（`devices`の`revoked_at`、`usage`、`state`を除く）
- 二重操作：同じ登録コードを2回使うと、2回目は`pair_failed`（`invalid`）で、失敗として数える（v8と同じ）。［声を起こす］を続けて押しても、起きている途中なら何もしない

### 画面の項目とデータの対応（v9で足す・変えるもの）

- S01h：出典の行 ← `turn_search_done.citations`（ページ名、URLのドメイン）、聞き流した発言の行 ← `turn_ignored`
- S03a：端末の行 ← `devices`と接続、入力元・マイク・身振り ← `status`、サービスの行 ← `health`（`stt`・`llm`・`tts`・`search`）、今月の検索回数 ← `usage.searchCount`、会話ログの件数 ← `logCount`、できごと ← `/admin/events`の`event`
- S03b ← `health.tts`が`starting`・`sleeping`、S03c ← `robotConnected`が`false`、S03d ← `health`のいずれかが`false`・`down`、S03e ← 登録コードの面の拡大

## 8. トークンとi18n

- v5のまま。`specs/`のトークン・brand・マスターSVGの写しは、checkコマンドで一致を確かめる（v9のマスターSVGはC2PAのメタデータが加わっただけで、図形は同じ。写しは取り込みのときに置き換えた）
- 辞書の文言は、モックの`DICT.ja`から、その画面を実装する項目で`packages/i18n/messages/ja.json`へ移す（S01hの出典の行はPhase 14、聞き流しの行はPhase 15、`admin.*`はPhase 17）。疑似ロケールも生成し直す
- 管理ページの文言も辞書から参照する。サービスの状態・できごとの文は、キーとプレースホルダで組み立て、文字列を連結しない

## 9. checkコマンド

`bun run check`の内容はv8のまま（`tsc`・Biome・`bun test`・i18nの検査・トークンの検査）。`apps/admin`はワークスペースに入るため、自動で対象になる。backendの型は`wrangler types`で作るWorkersの型を使う（作ったファイルをGitで管理するか、checkコマンドの前に作るかは、Phase 13で決める）。`apps/launcher`はPhase 17で外れる。Rustの部分（機体アプリの`SerialLink`）は`cargo test`を`CONTRIBUTING.md`の手順で行い、checkコマンドには入れない（v8のまま）。

## 10. 開発と動作確認

検証は次の段階で行う。各Phaseのwalkは、この順に並べる。

- **スタブ**：開発機で`wrangler dev`を、音声認識・LLM・声をスタブにして動かす。APIキーは要らない。【エージェント】の検証の多くはこの段階で行う。機体アプリは開発機でも動かせる（マイクは開発機のもの）
- **実際のサービス**（Phase 14から）：開発機の`wrangler dev`から、Workers AI・Claude API・声のコンテナ（またはローカルのVOICEVOX ENGINE）を呼ぶ。Workers AIを`wrangler dev`から呼ぶ方法（リモートのバインディング）と、Containersをローカルで動かすのに要るもの（Docker）は、Phase 14の着手時に確かめる。費用がかかるため、比較スクリプトは見積もりの承認のあとに流す
- **実機**（Phase 13〜17）：`wrangler dev`をLANで待ち受け（待ち受け先の指定は着手時に確かめる）、`publicUrl`をLANのアドレスにして、機体・タブレット・スマホを登録する
- **本番と会場と同じ条件**（Phase 18）：`wrangler deploy`した本番に、モバイルルーター（なければスマホのテザリング）から機体・タブレット・スマホをつなぎ、スタッフのスマホからAccessを通って管理ページを開く
- **費用**：Workers Paid（月5ドル。アカウントで共用）、Workers AIのwhisper（音声1分あたり0.000513ドル）、Claude Haiku 5.5（100万トークンあたり入力0.10ドル・出力0.50ドル）、Web検索（1,000回あたり10ドル＋結果のトークン）、Containers（使った時間の分）。値はSPEC v9の3節のもので、比較スクリプトの見積もりを出すときに、公式の料金表で確かめ直す
- **バックエンドPC**：Phase 18でcloudflaredとランチャーを止めたあとは使わない。片付け（アンインストール、自動サインインの解除）はユーザーの判断で行い、計画には置かない
