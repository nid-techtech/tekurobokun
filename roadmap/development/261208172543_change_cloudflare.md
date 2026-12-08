# 仕様変更：バックエンドをCloudflareに移す（claude.aiの改訂版 v9 の取り込み、System 3.0.0）

- 状態: 承認済み（新版 261208173022、プランアセット v9）
- 対象: プランアセット v8 → v9、imple・tasks・walk（261121065021）→ 新版
- きっかけ: claude.aiで作った改訂版プランアセット（`tekurobokun_SPEC.md`ほか。v9）が、リポジトリのルートに置かれた。変更点の要約は、SPEC v9の冒頭の「変更点の要約」を正とし、ここでは繰り返さない（要点：バックエンドを自宅のバックエンドPCからCloudflare（Workers・Durable Objects・Workers AI・Containers）へ移す、LLMをClaude API（Claude Haiku 5.5）に、検索をClaude APIのWeb検索ツールに替える、ランチャーをWorkersが配信する管理ページ（`apps/admin`）に替える、話しかけられたときだけ返事をする、履帯での走行と首を振る身振りを戻す、バージョンの付け方を決める）

## 取り込みの前に確かめたこと

- ルートのファイルとSPEC v9の「同梱するデザインアセット」は一致する（SPEC・mock S01〜S03・tokens・brand・icon_master・system_const）。ほかに`tekurobokun_mock_work.html`（全画面をまとめたclaude.aiの作業用ファイル。S01〜S03とはタイトル・説明・表示の絞り込みだけが違う）があるが、アセットの一覧にないため取り込まない（ユーザーの判断。ルートからはユーザーが消した）
- `tokens.css`・`brand.md`はv8と同じ。`icon_master.svg`は、C2PAのメタデータ（`<metadata>`）が加わっただけで、図形とレイヤー構成は同じ。各モックのブランドトークンのブロックもv8から変わっていない
- 画面IDの一覧（S01a〜S01i、S02a〜S02i、S03a〜S03e）は、モックの画面と一致する。モックに「決めたいこと」の節は残っていない
- v8からのモックの変更：S03は管理ページに作り直し（スマホ390幅が基準、1280幅以上で2列）、S01hに聞き流した発言の行（`.sh.ignored`、薄い色で`(聞き流し)`）と検索の出典の行を足した、S01・S02の注記の「ランチャー」を「管理ページ」にした

## 取り込むときに直すこと（SPEC v9・system_const v9）

1. **公開ホスト名**：SPEC v9は`tekurobo.nid-techtech.com`を「v8で決めた公開ホスト名」としているが、T10-8で実際に作ったトンネルとT10-13で入れ直したPWAは`tekuroboapi.nid-techtech.com`。ユーザーの判断で、**`tekuroboapi.nid-techtech.com`を引き継ぎ**、トンネルのDNSレコードを消してWorkersのカスタムドメインに付け替える。オリジンが変わらないため、PWAの入れ直しは要らない見込み（端末のトークンはDurable Objectに新しく作るため、機体とconsoleの登録はやり直す）。SPEC v9の4節「ドメイン」・10節と、`system_const_v9.html`の1か所を直す
2. **返事の形式の書き間違い**：SPEC v9の2節「話しかけられたときだけ返事をする」に`{reply, say, emotion, search}`とあるが、v9では検索をClaude APIのWeb検索ツールに任せ、`search`の項目はなくなる（2節「会話」は`{reply, say, emotion, gesture}`、`system_const`も同じ）。`{reply, say, emotion, gesture}`に直す。`reply`は真偽値（返事をするか）

## v8の残りの扱い（ユーザーの判断）

- **廃止**：W10-8〜W10-12（GPUでの正→副の切り替え、ランチャーの操作、無人の立ち上げ、名前付きトンネル経由の登録、アイコンの見え方）、T11-8・W11-7（会場と同じ条件での通し）。OSCの展示で実地に動いたことを検証の代わりとし、v9でランチャー・トンネル・バックエンドPCごとなくなるため
- **残す**：Phase 12（公開の準備）を、OSC版`2.0.0`のリリースに変えて行う。SPEC v9の7節どおり、2.0.0を出してからv9（Phase 13以降）に着手する

## 変更内容

### Phase 12：OSC版 2.0.0（v8の構成のまま出す）

- 見出しを「Phase 12: 公開の準備（OSC版 2.0.0）」にする
- T12-1：依存を、廃止したW11-7からT10-13に替える。文言（声は外に送らず、検索語だけをTavilyに送る）は変えない（2.0.0はv8の構成のため）
- T12-3：0.2.0を2.0.0にする。あわせて、バージョンの振り直し（SPEC v9の7節）を行う：`CHANGELOG.md`の`0.1.0`を`1.0.0`（メイカーズ版）に書き換え、`timeline.md`に訂正の行を追記し（過去の行は書き換えない）、タグを打つコミットの候補（`tekurobokun-lite`の`v0.1.0`、このリポジトリの`v1.0.0`・`v2.0.0`）を出す。タグはユーザーが打つ
- W12-1〜W12-3は変えない

### Phase 13〜19：v9（System 3.0.0）

各Phaseの終わりで、そこまでの機能を開発機で動かして確かめられる形にする。実機（機体・タブレット・スマホ）の検証は、依存する実装がそろう最初のPhaseに置く（v7からの方針のまま）。実機は、Phase 17までは開発機の`wrangler dev`にLANでつなぎ、Phase 18で本番（`tekuroboapi.nid-techtech.com`）につなぐ。バックエンドPCでの作業はなくなる。

- **Phase 13：Workersへの土台（スタブで全体が動く）**
  - `packages/protocol`をv9の形にする（`PROTOCOL_VERSION = 1`と`hello`での送信・食い違い時の切断、返事の`gesture`、ログの行の聞き流しの印と出典、ttsの状態（稼働中・起動中・休止）、機体の接続の有無、管理用APIの型（端末・入力元・マイク・リセット・状態・ログの書き出し・ttsを起こす・身振りの停止）。正副のLLMとランチャーのハートビートの型は消す）
  - backendの中身（`ConversationSession`・`InputSourceRegistry`・`DeviceAuth`・`ContentFilter`）から、実行環境に依存する処理（時刻・保存・`fetch`）を注入の形に切り出す
  - Workerの入口と`RobotHub`（Durable Object、SQLiteストレージ、WebSocket Hibernation API）、consoleの静的配信、`wrangler.jsonc`（名前`tekurobokun`、秘密でない設定は`vars`）。端末・検索回数・会話ログをSQLiteに置き、3か月より古いログを消す。音声認識・LLM・声はスタブで、APIキーなしで`wrangler dev`が動く
  - 管理用APIをAccessで守るパスへ移す（WorkerでAccessのJWTを確かめる。`wrangler dev`のときだけ確認を外せる）。開発用のCLI（`scripts/admin.ts`）を新しい管理用APIに合わせる。`OperatorConsole`はなくす（Workersに標準入力がないため）
  - 機体の`RobotLink`とconsoleの`Link`の接続先をWorkersのURLにし、`PROTOCOL_VERSION`を送る
  - Bunの`Server`・起動の入口とファイルへの保存をなくす。`config/backend.*.json`の設定を`wrangler.jsonc`の`vars`へ移す（v8の外部サービスの実装はPhase 14で置き換えるときに消す）
  - `CONTRIBUTING.md`の開発の手順を`wrangler dev`にする
  - walk：checkコマンド、スタブでの結合（登録・無効化・失敗の制限・会話・休止からの復帰・protocolの食い違い・JWTのない管理用APIの拒否・ログの期限）、ユーザーが開発機で機体アプリとconsoleを`wrangler dev`につなぐ
- **Phase 14：クラウドの外部サービス（音声認識・Claude・声）**
  - 【ユーザー】Workers Paid、AnthropicのAPIキー（開発機は`.dev.vars`）、ローカルでContainersを動かすためのDocker（要るかは着手時に確かめる）を用意する
  - `SpeechRecognizer`をWorkers AI（`@cf/openai/whisper-large-v3-turbo`）にする。捨てる判定に使える値が返るかを確かめ、返らなければSPEC v9の9節のとおり決まり文句の一覧と音声の長さで代える。`whisper-server`の実装・設定・`setup_whisper.ps1`を消す。`bench_stt.ts`をWorkers AIに流す形にする
  - `DialogueEngine`をClaude API（公式SDK、`respond`ツール`strict: true`、`web_search`（`max_uses: 1`・`user_location`・`allowed_callers: ["direct"]`）、ストリーミングで検索の開始・検索語・出典・`respond`の引数を取り出す、定型の前置き、今月の検索回数とトークン数、上限で`web_search`を渡さない、検索の失敗は検索なしで答える、人格プロンプトのキャッシュ、effort）にする。Haiku 5.5でWeb検索が使えるかはModels APIで着手時に確かめる。`WebSearcher`（Tavily）・llama-serverの実装・正副の別名をなくす。会話ログにモデルのID・トークン数・出典のURLを足す
  - `bench_dialogue.ts`をHaiku 5.5とSonnet 5.5の比較にし、実行前に呼ぶ回数と費用の見積もりを出す
  - consoleのS01hに、検索の出典の行（ページ名とドメイン）を足す
  - `TtsEngine`をContainersのVOICEVOX ENGINE 0.25.2（CPU版）にする（`apps/backend/containers/voicevox/`のDockerfile、インスタンス、休止までの時間、機体の接続時と［声を起こす］で起こす、起きるまで機体は考え中の顔、開発機ではローカルのエンジンにも向けられる）
  - `ServiceHealth`：呼んだ結果からstt・llm・tts・searchの状態を決め、機体（S02e）・console（S01f）・管理ページへ知らせる
  - 【ユーザー】人格プロンプトをClaude向けに書き直すかを決め、要れば書き直す（SPEC v9の9節）
  - 費用の見積もりをユーザーが承認してから比較スクリプトを流し、effort、検索の絞り込み（`allowed_callers`）、捨てる条件のしきい値を決める
  - walk：checkコマンド、モックとの照合（S01h）、実際のサービスでの会話・検索と出典・上限・失敗時の表示・声のコンテナの休止と起動、ユーザーによるS01hの目視と実機での音声の会話
- **Phase 15：話しかけられたときだけ返事をする**
  - `AddresseeGate`（名前の一覧と表記ゆれ、会話中の時間（初期値20秒）、当たらなければClaudeに判定させる指示）、判定の基準の指示（設定のファイルで直せる形）、判定の間は待機の顔、聞き流した発言は履歴に入れるが無音の時間を延ばさない、会話ログに判定の結果と当たった規則
  - consoleのS01hに、聞き流した発言の行（薄い色、`(聞き流し)`）を足す
  - 比較スクリプトに、来場者どうしの会話・呼びかけ・会話の続きを混ぜた台本を足し、返事をした割合・聞き流した割合を出す
  - walk：checkコマンド、モックとの照合（S01h）、判定の規則と顔の振る舞い、比較スクリプトの結果（費用の承認のあと）、ユーザーによるS01hの目視と実機（来場者どうしの会話を聞き流すか）
- **Phase 16：走行と身振り**（v7のPhase 9を戻し、身振りを足す）
  - v7のT9-2〜T9-5（押している間だけ動く`DriveStateMachine`、`InputRouter`のkeyup・blur・自動リピートの無視、`DriveController`・`DriveOutput`・`SerialLink`の配線、走行中のマイクの停止、デバッグHUD、`CONTRIBUTING.md`）を、新しいIDで置く
  - `GesturePlayer`（`shake`・`look_left`・`look_right`を旋回の並びに変える、最初の文を話し始めるときに1回、1回の時間・速さ・合計の上限、キー操作での中断と直後の待ち、身振りの停止の設定、動き終えてからマイクを戻す）と、`gesture`を使う場面の指示
  - v7のT9-1（スケッチを`apps/robot/arduino/`へコピー）は置かない。SPEC v9の7節のとおり、スケッチとシリアルの形式（`serial: 1`）はHardwareのリポジトリ（`nid-techtech/tekurobokun-hardware`、新規）に置く。【エージェント】が`serial: 1`の説明の文案を書き、【ユーザー】がリポジトリを作ってスケッチと文案を置く（リポジトリの作成はユーザーが行う）
  - walk：checkコマンド、`RecordingDriveOutput`での走行と身振りの振る舞い、`SerialLink`の単体テスト、ユーザーによる実機（履帯を浮かせて、続けてArduinoと履帯で止まる各場合と身振り、速さと時間を決める）
- **Phase 17：管理ページ**
  - `apps/admin`の土台（素のTypeScript＋Vite、`tokens.css`、i18n（S03の文言を`admin.*`として辞書へ）、マスターSVGからのファビコン、Workersの`/admin`で配信、ランチャーの`view.ts`・`format.ts`・`qr.ts`を移す）
  - S03a〜S03eを作る（端末の一覧と解除、入力元、マイクの一時停止、会話のリセット、身振りの停止、サービスの状態とttsを起こす、帯、登録コードのQR・文字・残り時間・新しいコード・画面いっぱいの拡大、今月の検索回数とログの件数、JSON Linesの書き出し、できごと。390幅が基準で1280幅以上は2列）
  - `apps/launcher`をなくす（コード、`config/launcher.default.json`、アイコンの生成の対象、タスクスケジューラのスクリプト、辞書の`launcher.*`、checkコマンドとCIの参照）
  - walk：checkコマンド、モックとの照合（S03a〜S03e）、ユーザーによるスマホのブラウザでの目視（疑似ロケールを含む）
- **Phase 18：本番への切り替えと、会場と同じ条件での通し**
  - 本番の設定（カスタムドメイン`tekuroboapi.nid-techtech.com`、Accessの値、Containersの本番の設定）と、`CONTRIBUTING.md`の本番の手順（`wrangler deploy`、`wrangler secret put`、Accessの設定、トンネルのDNSレコードからの付け替え）。バックエンドPC・ランチャー・whisper-server・トンネル・Chrome Remote Desktopの節を消す
  - 【ユーザー】トンネルのDNSレコードを消してcloudflaredを止め、Accessのアプリケーションを作り、Secretsを入れて`wrangler deploy`する。機体とconsoleを登録し直す
  - walk：ユーザーによる会場と同じ条件（モバイルルーター）での通し（会話・検索・聞き流し・身振り・スマホからの管理ページ・QRでの登録・回線の切断と復帰・応答時間）、エージェントによる書き出したログの集計（応答時間・聞き流しの割合・検索回数・トークン数）、ユーザーによるアイコンとファビコンの見え方
- **Phase 19：公開の準備（System 3.0.0）**
  - 【ユーザー】掲示とREADMEの注意事項の文言（声はCloudflareへ、文字と検索語はAnthropicへ送る、ログは最大3か月）を決める
  - READMEとAbout欄の文案（互換表：System・protocol・serial・Hardware rev・周辺環境の版。0.1.0〜3.0.0の行）、`CONTRIBUTING.md`の古い記述
  - 3.0.0のリリース準備（`CHANGELOG.md`、バージョン、`timeline.md`に「リリース準備 3.0.0（プランアセット v9）」、機体アプリの`tauri build`の確認）
  - walk：checkコマンド、READMEの通読、CI

### 推奨（新規のPhase）

- Phase 13：`Opus・high以上`（backendの中身から実行環境を切り出す項目は`Opus・xhigh以上`。既存の設計を保ったままの組み替えのため）
- Phase 14・15・16：`Opus・high以上`（`bench`の書き直し・S01hの行・`CONTRIBUTING.md`は項目ごとに下げる）
- Phase 17：`Sonnet・high以上`（S03a〜S03eは管理用APIとイベントの購読を含むため`Opus・high以上`）
- Phase 18・19：`Sonnet・high以上`

## 変更にしない範囲

- トークンの値、マスターSVGとそのレイヤー構成、アイコンの余白ルール、デザインシステム（独自実装）
- S01a〜S01g・S01i、S02a〜S02iの画面構成（S02はv8から変更なし）
- 会話の振る舞い（入力元は同時に1つ、1ターン1回の検索、検索の失敗時は検索なしで答える、質問のループの防止、自己認識、文単位の音声合成、禁止語、考え中・調べ中・話し中の入力の扱い、90秒の無音で履歴を区切る）
- 登録コードとトークンの方式、失敗の制限の値
- 機体の`VoiceCapture`と無音検出、QRでの登録、カメラとマイクの許可
- 機体アプリの識別子（`com.nid-techtech.tekurobokun`）、Tauri 2系、p5.js 2系、Paraglide JS 2、モノレポの構成
- Phase 1〜10の完了済みの項目（IDとチェックを引き継ぐ）

## 影響するドキュメントと項目

### プランアセット（v9。v8は`archived/`へ）

- ルートの各ファイルを`_v9`の名前で`specs/`へ移す（`tekurobokun_mock_work.html`は除く）
- `tekurobokun_SPEC_v9.md`：上の「取り込むときに直すこと」の1・2
- `tekurobokun_system_const_v9.html`：公開ホスト名を`tekuroboapi.nid-techtech.com`に直す
- そのほか（brand・icon_master・mock・tokens）は中身を変えない

### imple（新版）

v9に合わせて書き直す。1節（方針：Workersとスタブ、実機は`wrangler dev`にLANで、Phaseの一覧）、2節（`apps/admin`を足し`apps/launcher`をなくす、`apps/backend/containers/voicevox/`、`wrangler.jsonc`、`config/`・`data/`・`logs/`の扱い）、3節（`Worker`・`RobotHub`・`SpeechRecognizer`・`DialogueEngine`・`AddresseeGate`・`TtsEngine`・`ServiceHealth`・`ConversationLog`・`AdminApi`・`AdminView`・`RobotLink`・`DriveStateMachine`・`SerialLink`・`GesturePlayer`。`WebSearcher`・`OperatorConsole`・ランチャーを消す）、4節（`PROTOCOL_VERSION`、`respond`の引数、管理用API）、5節（判定中の状態と聞き流し）、6節（`wrangler.jsonc`の`vars`とSecrets、機体の`drive`・`gesture`）、7節（SQLiteの表、保存期間、動きで見るデータの増え方、S03・S01hの項目とデータの対応）、9節（checkコマンドに`apps/admin`）、10節（`wrangler dev`、スタブ、ローカルのVOICEVOX、Containers）

### tasks・walk（新版。完了済みの項目はIDとチェックを引き継ぐ）

- Phase 10：W10-8〜W10-12を`- W10-n → 廃止（v9でランチャー・トンネル・バックエンドPCをなくしたため）`にする。引き継ぎのメモを書き直す
- Phase 11：見出しを「Phase 11: 会場と同じ条件での通し（v9で廃止）」にし、T11-8・W11-7を廃止の行にする（会場と同じ条件での通しはW18で行う）
- Phase 12：上の「Phase 12」のとおり
- Phase 13〜19：新規
- 冒頭の説明：目標を「OSC版2.0.0（Phase 12）を出し、System 3.0.0（Phase 19）まで」にし、「（バックエンドPCで）」の決まりは、未完了の項目に残らないため消す

### そのほか

- `timeline.md`に、プランアセット v9の行（claude.aiの改訂版を取り込み、System 3.0.0）を追記する
- `docs/brand/tekurobokun_icon_master.svg`（マスターSVGの写し）を、v9のものに置き換える（C2PAのメタデータだけの違いで、checkコマンドのトークンの検査が写しの一致を確かめるため。図形が同じなので、生成済みのアイコンは作り直さない）
- コード・設定・`CONTRIBUTING.md`・READMEは、この変更では変えない（各Phaseの項目で変える）
