# tekurobokun tasks（バックエンドをCloudflareに移す版）

目標は、OSC版2.0.0（Phase 12。v8の構成）を出し、System 3.0.0（Phase 19。v9の構成）まで。Phase 1〜5はv5（展示版）で完了済み。設計は`261208173022_imple_cloudflare.md`（v8までの設計は`archived/261121065021_imple_no_drive.md`、v5までは`archived/261114070529_imple_exhibition.md`）。v9への変更は`development/261208172543_change_cloudflare.md`、v10（機体のCPUの型番の訂正だけ。項目の構成は変えていない）は`development/261208185216_change_cpu_model.md`。実機の検証は、依存する実装がそろう最初のPhaseに置く。v8で走行をスコープ外にしてPhase 9を廃止し、v9でPhase 16として戻した。v9でランチャー・名前付きトンネル・バックエンドPCをなくしたため、Phase 10の残りとPhase 11を廃止した（会場と同じ条件での通しはPhase 18）。Phase 10までの完了済みの項目にある「（バックエンドPCで）」は、当時の記録として残す。

## Phase 1: 土台
Phaseの推奨: Opus・high以上
- T1-1 → T4-10へ移動（実機での会話の確認を、先に開発機の仮のサーバーで行うため）
- [x] T1-2 【エージェント】Bunのワークスペースでモノレポを作る（`apps/backend`・`apps/console`・`apps/robot`・`packages/protocol`・`packages/i18n`・`packages/theme`、ルートの`package.json`・`tsconfig`・`.gitignore`）
  - 実施: Opus・high
  - メモ: TypeScript 7.0.2。共通設定は`tsconfig.base.json`、ルートの`tsconfig.json`は`scripts/`用（T1-7で中身ができるまで型検査の対象外）。`apps/robot/package.json`は仮置きで、T1-3でヘボコン版の内容に差し替える
- [x] T1-3 【エージェント】ヘボコン版（`../tekurobokun-lite`）を履歴なしで`apps/robot`へコピーし、モノレポで動くようにする。識別子とproductNameを変え、走行と音声スロットの配線を外す（`f`・`/`は残す）
  - 実施: Opus・high
  - メモ: シリアル通信はRust側でも未配線（`serial_link`はコードだけ残す）。起動時の挨拶（hello_world.wav）は音声スロットとは別のため残した。音声スロットの設定・WAVと`AudioSlotRegistry`は未配線で残る
  - 推奨: Sonnet・high以上
  - 依存: T1-2
- [x] T1-4 【エージェント】`packages/protocol`にメッセージの型と検証関数を定義し、単体テストを書く
  - 実施: Opus・high
  - メモ: `parse*Message`は受け取った文字列（JSON）を引数に取り、型にある項目だけで組み立て直して返す。`index`は0以上の整数、`thinkingMs`・`autosendMs`・`fontSizePx`は0以上の有限数として検証する
  - 依存: T1-2
- [x] T1-5 【エージェント】トークンを配置する：`specs/`のトークンを`packages/theme/tokens.css`へ、`brand.md`とマスターSVGを`docs/brand/`へコピーし、M PLUS 1 CodeとDotGothic16のフォントファイルをOFLのライセンス文と一緒に同梱する
  - 実施: Opus・high
  - メモ: `@font-face`は`packages/theme/fonts.css`に分けた（`tokens.css`は`specs/`と一致させるため）。フォントはgoogle/fontsのTTF（M PLUS 1 Codeは可変・wght 100〜700）
  - 推奨: Sonnet・medium以上
  - 依存: T1-2
- [x] T1-6 【エージェント】i18nの基盤を作る：`packages/i18n`にParaglide JS 2を入れ、モックの辞書を移す。疑似ロケールの生成、ロケールの判定・保持・フォールバック、`lang`属性、ロケールごとの書体を用意し、consoleとrobotから参照できるようにする
  - 実施: Opus・high
  - メモ: Paraglideは2系の最新（2.29.3。最新の3系はスペックシートの指定外）。コンパイルはViteプラグインでなくCLIで、`bun install`のpostinstallと`packages/i18n`の`compile`で行い、出力（`src/paraglide`）は共有でGit管理外。疑似ロケール`ja-x-pseudo`は公開版のビルドにも入るが、実行時に開発時以外は選べない。型は`tsconfig.base.json`の`allowJs`でJSDocから得る
  - 依存: T1-5
- [x] T1-7 【エージェント】checkコマンド（`bun run check`）を作る：`tsc`、Biome、`bun test`、i18nの検査、トークンの検査を実行し、失敗した部分だけを表示する
  - 実施: Opus・high
  - メモ: 未使用キーは警告にとどめ、失敗にしない（Phase 2・3で画面を作るまで大半が未使用のため）。検査を通すため、robotの`styles.css`の色・pxの直書きをトークンに置き換え、HUDの「(なし)」を辞書（`debug.no_caption`）に移した。Biome 2.6.6の整形を全体に適用
  - 依存: T1-3, T1-4, T1-6
- [x] T1-8 【エージェント】`CONTRIBUTING.md`の骨格を書く（受け付け方針、開発環境、セットアップ、checkコマンド、開発機の仮のサーバーの用意と、llama-server・VOICEVOXの動作確認のコマンド）
  - 実施: Opus・high
  - メモ: llama.cppのWindows版は`b{番号}`のビルドに付く（`v0.9.0`などの版のリリースには実行ファイルがない）。llama-serverの既定ポートは9931に変わっていたため、手順では`--port 8080`を明示した。モデルはggml-org/gemma-4-E2B-it-GGUFの`Q4_0`
  - 推奨: Sonnet・medium以上
  - 依存: T1-7
- [x] T1-9 【ユーザー】開発機（Windows）に仮のサーバーを用意する：llama-server（Windows版）とGemma 4 E2BのGGUF（4bit）、VOICEVOX ENGINE 0.25.2（Windows版）。用意の手順はT1-8で`CONTRIBUTING.md`に書く
  - 依存: T1-8
  - CPUで動かす想定。開発機のGPUが使えればそれでもよい

## Phase 2: 文字だけの会話
Phaseの推奨: Opus・high以上
引き継ぎ: W2-1〜W2-3通過（修正2件は`development/261113035214_fix_phase2.md`）。W2-4（現W2-8）が不合格だったため仕様変更（`development/261113061803_change_console_pwa_viewport.md`、プランアセット v2）。T2-9〜T2-12完了。walkの記載順をIDの番号順にそろえ、W2-4→W2-8、W2-5→W2-9に移した。Phase 2の検証（W2-1〜W2-9）はすべて通過。次はPhase 3のT3-1から（`/clear`してから）。`emotion`は入力ページに出ず、機体の表情（Phase 3）で使う。タブレットのブラウザはEdge（Android）
- [x] T2-1 【エージェント】バックエンドの骨格を作る：設定ファイルの読み込み、`Bun.serve`でのHTTP（入力ページの配信）とWebSocket、`hello`・`welcome`、接続の管理、`HealthMonitor`
  - 実施: Opus・low
  - メモ: ポートは8787、WebSocketは`/ws`、配信は`apps/console/dist`。設定にはimple 6節の項目のほか、`llm.jsonSchema`・`maxTokens`・`temperature`・`timeoutMs`と`historyDisplayTurns`を足した。HealthMonitorは`/health`（llama-server）と`/version`（VOICEVOX）を問い合わせ、機体の接続の有無も持つ
  - 依存: T1-4
- [x] T2-2 【エージェント】`DialogueEngine`（llama-server版とスタブ）を作る：人格プロンプトと直近の往復、JSONスキーマ制約の可否の確認、返事の検証とフォールバック、考えた時間の計測。単体テストを書く
  - 実施: Opus・low
  - メモ: llama-serverの`/v1/chat/completions`は`response_format: {type: "json_schema", json_schema: {schema}}`を受け付ける（tools/server/README.mdで確認）ため、これを使う。思考出力は`chat_template_kwargs.enable_thinking: false`で止める。返事の形式の指示は`apps/backend/src/dialogue/reply_format.md`。スタブは「崩れ」で形式の崩れ、「落ちて」でLLMの失敗を再現する
  - 依存: T2-1
- [x] T2-3 【エージェント】`InputDeviceRegistry`と`ConversationSession`（待機中・考え中、受付可否、履歴、機体がいないときは返事のあとすぐ待機中）を作る。単体テストを書く
  - 実施: Opus・low
  - メモ: Phase 2では、返事のあと常にすぐ待機中に戻る（話し中への分岐はPhase 3で足す）。LLMが失敗した発言は、返事のない発言として表示用の履歴に残る
  - 依存: T2-2
- [x] T2-4 【エージェント】入力ページを作る：接続と自動再接続、端末名、状態行、シェル風のログ、入力行（自動送信の進捗バー、送る・消す）、設定の反映（文字の大きさ・プロンプト・待ち時間）、`prefers-reduced-motion`
  - 実施: Opus・low
  - メモ: プロンプト行の時刻は、モックに合わせて時:分:秒にした（implは時:分）。考えた時間の書式として辞書キー`shell.duration`を足した。`?device=`を省略すると`tablet`。S01f・S01gの全面の案内はPhase 4で作るため、いまは切断中に状態行を「つながっていません」にして入力行を隠すだけ
  - 依存: T1-6, T2-3
  - 画面: S01a, S01b, S01c, S01e
- [x] T2-5 【エージェント】モデル比較のスクリプト（`scripts/bench_dialogue.ts`）を作る：同じ質問のセットを接続先ごとに投げ、考えた時間、形式の崩れの数、返事を一覧にする
  - 実施: Opus・low
  - メモ: 接続先と質問は`config/bench.default.json`（`bench.local.json`で上書き）。結果は`logs/bench/{日時}.md`。動作は偽のサーバーでだけ確かめた
  - 推奨: Sonnet・high以上
  - 依存: T2-2
- [x] T2-6 【ユーザー】人格プロンプトの初版を`config/persona.md`に書く（全体構想の人格設定を土台に、短く）
  - 依存: T2-2
- T2-7 → T4-11へ移動（モデルの比較はバックエンドPCの準備のあとに行うため）
- [x] T2-8 【エージェント】`CONTRIBUTING.md`に、バックエンド（スタブを含む）と入力ページの起動方法、設定ファイルを追記する
  - 実施: Opus・low
  - 推奨: Sonnet・medium以上
  - 依存: T2-4
- [x] T2-9 【エージェント】入力ページをPWAにする：Webアプリマニフェスト（名前、`start_url`は`/?device=tablet`、`display`は全画面、横向き、アイコン）と、マスターSVGから入力ページのアイコン（PWA用のPNGとファビコン）を作り、バックエンドから配信する。インストールの条件（Service Workerの要否を含む）とEdge（Android）での扱いを、公式ドキュメントで確かめてから作る
  - 実施: Opus・high
  - メモ: web.devのインストール条件（名前、192・512pxのアイコン、`start_url`、`display`）を満たし、Service Workerは置かない（ヘッドレスのEdgeの`Page.getInstallabilityErrors`が0件）。アイコンは`bun run console:icons`（`scripts/gen_console_icons.ts`がTauri CLIの`tauri icon`を呼ぶ）で`apps/console/public/icons/`に書き出す。色の値をトークンから写さないよう、マニフェストに`theme_color`・`background_color`は書かない。Android版Edgeでのインストールの操作と`fullscreen`の扱いは、Microsoftの公式ドキュメントに記載が見つからず、W2-8（旧W2-4）で実機で確かめる
  - 推奨: Sonnet・high以上
  - 依存: T2-4
- [x] T2-10 【エージェント】`ViewportFit`を作る：画面の高さを`visualViewport`の高さから下部マージンを引いた値に合わせ、ブラウザがずらした分を打ち消す。PWAとして起動していないときは、最初のタップで全画面表示にする。`console.bottomInsetPx`（初期値0）を設定ファイルと`ConsoleSettings`に足す。単体テストを書く
  - 実施: Opus・low
  - メモ: `.term`を`position: fixed`にし、`--viewport-height`・`--viewport-top`（JSで設定。未設定なら`100dvh`・0）で高さと位置を渡す。全画面表示は`click`（捕捉）で、全画面でなければタップのたびに要求する。PWA判定は`display-mode`の`fullscreen`・`standalone`
  - 依存: T2-4
  - 画面: S01a, S01b, S01c, S01e
- [x] T2-11 【エージェント】`CONTRIBUTING.md`に、タブレットへのインストール手順（Edgeのflags、登録するオリジン、オリジンが変わったらやり直すこと）と、設定の`console.bottomInsetPx`を追記する
  - 推奨: Sonnet・medium以上
  - 実施: Opus・low
  - メモ: Android版Edgeのflagsの表示名とインストールの項目名は公式ドキュメントで見つからず、Chromiumの名前で書いた。T2-12でChromeと同じと確かめ、注意書きを確認済みの内容に直した
  - 依存: T2-9, T2-10
- [x] T2-12 【ユーザー】タブレットのEdgeでflagsにバックエンドのオリジンを登録し、入力ページをPWAとしてインストールする（手順はT2-11の`CONTRIBUTING.md`）
  - メモ: flagsはChromeと同じ（`Insecure origins treated as secure`）。インストールして起動し、キーボードを出しても状態行と入力行が収まることをユーザーが確かめた
  - 依存: T2-11

## Phase 3: 機体で話す
Phaseの推奨: Opus・high以上
引き継ぎ: Phase 3の検証（W3-1〜W3-8）はすべて通過。次はPhase 4のT4-1から（`/clear`してから）。機体の発話をタブレットのディクテーションが拾って送り返すことがある（W3-8のメモ）。配置やマイクで対処するか、ソフトで抑える仕様変更にするかは未決。バックエンドPCはWindows 11（`development/261114061251_change_backend_windows.md`）。話者は琴詠ニア＝id 74。眠っている顔は未実装で、`SLEEP`は待機中と同じ顔（T4-2で描く）
- [x] T3-1 【エージェント】`TtsEngine`（VOICEVOX版とスタブ）を作る：文の分割、`/audio_query`→`/synthesis`、話者の設定。単体テストを書く
  - 実施: Opus・low
  - メモ: `apps/backend/src/tts/`。文は句点・感嘆符・疑問符（全角・半角）と改行で分け、続く閉じかっこは前の文に付ける。長さはWAVのヘッダーから求める。APIはVOICEVOX ENGINEのREADMEで確認。スタブは文字数×120ms（0.6〜8秒）の正弦波で、音量を5Hzで揺らす
  - 依存: T2-3
- [x] T3-2 【エージェント】`ConversationSession`に話し中を加える：文ごとの`speech`の送信（再生中に次の文を合成）、最後の`playback_done`で待機中、機体の切断で待機中、タイムアウト。単体テストを書く
  - 実施: Opus・low
  - メモ: 1文を送ったら機体の再生を待たずに次の文を合成する。タイムアウトは、送った音声を届いた時刻から順に再生し終える見込みの時刻＋`speakingGraceMs`で、最後の文を送ったときに仕掛ける。機体がいない・`health.tts`が`false`・読み上げる文がないときは、返事のあとすぐ待機中。`Server`は機体がすべて切断したら`robotDisconnected`を、`playback_done`は`handlePlaybackDone`を呼ぶ
  - 依存: T3-1
- [x] T3-3 【エージェント】機体の`RobotLink`（接続と自動再接続、`hello`、メッセージの受け取り）を作る
  - 推奨: Sonnet・high以上
  - 実施: Opus・low
  - メモ: `apps/robot/src/link/RobotLink.ts`。再接続の間隔は1秒から倍にして5秒まで。接続先は機体の設定`backend.url`（初期値`ws://127.0.0.1:8787/ws`）で、`apps/robot/src/config/config.local.json`（Git管理外）があれば項目ごとに上書きする。`main.ts`への配線はT3-5でまとめて行う
  - 依存: T1-3, T1-4
- [x] T3-4 【エージェント】機体の`AudioPlayer`を作り直す：WAVの順の再生、振幅から口の値、各文の再生終了の通知
  - 実施: Opus・low
  - メモ: 届いたらすぐデコードを始め、再生は届いた順。音は`AnalyserNode`を通して出し、`level()`でRMSを返す。口の開きは`audio/lipSync.ts`（設定`lipSync`の`floor`・`gain`・`attack`・`release`）。読めない音声は飛ばして再生終了だけ知らせる。`stop()`は列ごと捨てる。起動時のあいさつ（`hello_world.wav`）は再生しないことにした（音声スロットと同じく設定とファイルは残す）
  - 依存: T3-3
- [x] T3-5 【エージェント】`FacialEngine`と`IdleAnimator`を作る：`IDLE`・`SPEAKING`・`LOADING`、`emotion`の5種、まばたき・きょろきょろ（疑似乱数、設定で調整）、表情が変わらない間の描画頻度の抑制
  - 推奨: Sonnet・high以上
  - 実施: Opus・low
  - メモ: 図形の組み立て（`facial/shapes.ts`、目の崩し方はモックS02c・S02dの値）と、状態から顔を決める`FaceState`をp5から分け、`FacialEngine`は描くだけにした。描画は待機中10fps・話し中と考え中30fps（設定`render`）で、形が前のフレームと同じなら描き直さない。話し終えたあと感情の目を`render.emotionHoldMs`（1.5秒）残す。口はモックに合わせて角丸（`facial.mouth.cornerRadius`）。表示状態は`facial/displayState.ts`でimple 4節どおりに決め、`SLEEP`はPhase 4まで待機中と同じ顔。`RobotLink`・`AudioPlayer`・`FacialEngine`の配線は`main.ts`で、`playback_done`は文ごとに返す。話し中でなくなったら残りの音声は捨てる
  - 依存: T3-4
  - 画面: S02a, S02b, S02c, S02d
- [x] T3-6 【エージェント】入力ページに話し中の表示を加える
  - 推奨: Sonnet・medium以上
  - 実施: Opus・low
  - メモ: 状態行「話し中」と入力行を隠すのはPhase 2の実装のまま。モックS01dに合わせ、話し中は最後の返事の行の末尾でカーソル（`.cursor`、`--cursor-blink`）を点滅させ、`prefers-reduced-motion`では止める
  - 依存: T3-2
  - 画面: S01d
- [x] T3-7 【ユーザー】開発機のVOICEVOXで話者を聞き比べて決め、`config/backend.local.json`に書く（仮でよい）
  - 依存: T1-9, T3-1
  - メモ: Web版のVOICEVOXで聞き比べ、琴詠ニア（ノーマル、スタイルid 74）に決めた。`tts.speaker: 74`。クレジット表記の要否は利用規約で確認する
- [x] T3-8 【エージェント】`CONTRIBUTING.md`に、機体アプリの起動方法と設定を追記する
  - 推奨: Sonnet・medium以上
  - 実施: Opus・low
  - メモ: 機体アプリの節に、スタブで会話を通す手順、別のPCのバックエンドにつなぐ`config.local.json`、設定の一覧を書いた。設定ファイルの節に、話し中の進み方と、VOICEVOX・機体がないときの振る舞いを足した
  - 依存: T3-6
- [x] T3-9 【エージェント】使うモデルをQwen3-4Bにする：`config/backend.default.json`の`llm.model`を`qwen3-4b`に、`config/bench.default.json`の接続先をQwen3-4B（8080）とE2B（8081）にする。`CONTRIBUTING.md`の「開発機の仮のサーバー」を、Qwen3-4B（8080、`--reasoning off`）を主、E2B（8081）を予備にした手順に書き直し、E4Bの手順を消す
  - 推奨: Sonnet・medium以上
  - 実施: Opus・low
  - メモ: `CONTRIBUTING.md`のllama-serverの節を、モデルの表（ポート・alias・ファイル・入手先）、Qwen3-4B（8080）とE2B（8081）の起動、予備への切り替えの`backend.local.json`に書き直した。設定ファイルの表と動作確認のコマンドのモデル名も`qwen3-4b`にした
  - 依存: T2-5, T3-8
- [x] T3-10 【ユーザー】開発機の仮のサーバーを、Qwen3-4Bをポート8080、E2Bをポート8081で起動し直す。`config/backend.local.json`の`llm`の上書き（ポート8082）と、比較のときに作った`config/bench.local.json`を消す
  - 依存: T3-9
- [x] T3-11 【ユーザー】人格プロンプト（`config/persona.md`）に「どうやって動いているか」への答えを足し、`bun run bench -- --target qwen3-4b --repeat 3`で、ずれた答えが減ったかを確かめる
  - 依存: T3-10
  - メモ: ベンチ（`logs/bench/261113191518.md`）は30問で失敗0・形式の崩れ0、中央値2765ms。「どうやって動いてるの？」は3回とも「AIが考えて、答えを発声しています」になり、ずれは消えた。代わりに会話例の言い回しをなぞり、「何ができるの？」にも同じ答えを返す。ユーザーの判断で、このままとする
  - メモ: 会話例を直して再測定（`logs/bench/261113193122.md`）。失敗0・崩れ0、中央値2995ms。パソコンの説明は「中にパソコン、別のパソコンで考える」でそろった

## Phase 4: 止まらない展示
Phaseの推奨: Opus・high以上
引き継ぎ: Phase 4の検証（W4-1〜W4-4、W4-6・W4-7）はすべて通過し、展示の1日目（261114）も問題なく稼働した。次はPhase 5のT5-1から（`/clear`してから）。W3-8の、機体の発話をディクテーションが拾う問題は未決
- [x] T4-1 【エージェント】バックエンドで、LLM・VOICEVOXの応答の有無を`status`に載せ、どちらかが落ちている間は入力を受け付けないようにする。復旧すれば自動で戻す
  - 依存: T3-2
  - 実施: Opus・low
  - メモ: VOICEVOXが落ちている間も受け付けない（`tts_unavailable`）。スタブでは`StubAvailability`で停止を再現する（キーはT4-3で割り当て）
- [x] T4-2 【エージェント】機体に、眠っている顔（切断中・LLMかVOICEVOXが落ちているとき）を加える
  - 推奨: Sonnet・high以上
  - 依存: T3-5, T4-1
  - 画面: S02e
  - 実施: Opus・low
  - メモ: 閉じた目の弧と揺れはモックS02eの値（半径90・幅±80、±10を6.4秒で1往復）。口の開きと揺れの幅・周期は`render`の設定値。prefers-reduced-motionでは揺れを止める
- [x] T4-3 【エージェント】`OperatorConsole`を作る：バックエンドPCのターミナルで、数字キーで有効な端末を切り替え、現在の状態を表示する
  - 依存: T4-1
  - 実施: Opus・low
  - メモ: `1`〜`9`で切り替え、`s`・Enterで状態、`h`で説明、Ctrl+Cで終了。スタブのときだけ`l`・`t`でLLM・VOICEVOXを止める・戻す。stdinがTTYでなければキー入力は無効（警告を出す）
- [x] T4-4 【エージェント】入力ページに全面の案内（つながらない、別の端末が有効）と自動での復帰を加える
  - 推奨: Sonnet・high以上
  - 依存: T4-1, T4-3
  - 画面: S01f, S01g
  - 実施: Opus・low
  - メモ: 案内を出すとき入力欄のフォーカスを外してキーボードを閉じる（モックのS01f・S01gはキーボードなし）。戻ったときキーボードが自動で開くかは端末しだいで、開かなければログのタップで開く（W4-4で確かめる）
- [x] T4-5 【エージェント】`ContentFilter`（入力と返事の検査、定型の返事への差し替え）を作る。単体テストを書く
  - 依存: T4-1
  - 実施: Opus・low
  - メモ: 照合は全角・半角、大文字・小文字、カタカナ・ひらがな、空白の違いを無視した部分一致（かなの同一視はT4-7でやめる）。定型の返事は順に使う。`config/filter.default.json`は禁止語なし・仮の定型の返事1件（T4-7で上書き）。禁止語に当たった入力は、以後もLLMの文脈に入れない。スタブでは禁止語「きんしご」と、「言わせて」で禁止語を含む返事を再現する
- [x] T4-6 【エージェント】`ConversationLog`（日ごとのJSONLへの追記、起動時の表示用の履歴の読み込み）を作る。単体テストを書く
  - 依存: T4-5
  - 実施: Opus・low
  - メモ: 書き込みは順に直列化し、失敗しても会話は止めない。崩れた行は読み飛ばす。LLMが落ちている間に有効な端末から届いた発言も`error: "llm_unavailable"`で残す（imple 7節の手順9）。スタブのときは`logs/stub/`に書き、本番のログに試しの行を混ぜない
- [x] T4-7 【エージェント】MosasoM/inappropriate-words-ja の`Sexual.txt`・`Offensive.txt`をもとに、普通の会話に当たる語を除いた禁止語リストと、定型の返事3件を`config/filter.local.json`に書く（出典とライセンスは`_source`）。照合でカタカナとひらがなを同一視するのをやめ、テストを直す
  - 推奨: Sonnet・medium以上
  - 依存: T4-5
  - メモ: 除く語と足す語は`development/261114070342_change_filter_words.md`の「除く語」のとおり
  - 実施: Opus・low
  - メモ: 298語（元の330語から除く語31語と重複3語を除き、2語を足した）。普通の文の試験で当たったのは「バカンス」（`バカ`）と「エロンゲーション」（`エロ`）だけ。「死ね」など暴力的な語は元のリストになく、入っていない（T4-12で足すか決める）
- [x] T4-8 【ユーザー】会話ログの保存期間と、ブースに掲示する文言を決める（VOICEVOXのクレジットを含む）
  - 依存: T3-7
  - メモ: 保存期間は最大3か月（ファイルの日付から3か月を過ぎたら手で消す）。掲示の文言は「会話ログデータは最大３ヶ月保持し、テクロボくんの学習に利用されます。その際、個人が特定される情報は手動で取り除きます。」。VOICEVOXのクレジットは「音声：VOICEVOX 琴詠ニア」と展示パネルに記載した（VOICEVOXの利用規約が求める「VOICEVOXを利用したことがわかるクレジット表記」に当たる。琴詠ニア個別の規約は公式サイトで見つけられず未確認）
- [x] T4-9 【エージェント】`CONTRIBUTING.md`に、バックエンドPC（Windows 11）の準備（仮のサーバーの手順を土台に、Vulkan版のllama-server、ファイアウォール、スリープとWindows Updateの設定）、展示当日の起動手順、端末の切り替え方、`config/filter.local.json`（Git管理外）のバックエンドPCへの置き方を追記する。あわせて、冒頭と「開発機の仮のサーバー」の節にある「バックエンドPC（Ubuntu）」の記述を直す
  - 推奨: Sonnet・medium以上
  - 依存: T4-6, T4-7
  - 実施: Opus・low
  - メモ: 「バックエンドPC（本番）」「展示当日の運用」（起動、端末の切り替え、会話ログの整理）の節を足し、「禁止語と会話ログ」を「設定ファイル」のあとに足した。Phase 4で古くなった記述（眠っている顔、スタブのキーと禁止語、全面の案内、受付の条件、VOICEVOXのクレジット）も直した。llama-serverのオプション（`--list-devices`・`-ngl all`）は公式のREADMEで確認
- [x] T4-10 【ユーザー】バックエンドPC（Windows 11）を準備する：llama-server（Vulkan、v0.7.0以降）をRX480で起動できるようにし、Qwen3-4B・Gemma 4 E2BのGGUF（4bit）を用意する。VOICEVOX ENGINE 0.25.2（Windows CPU版）とBun 1.4を入れ、リポジトリを置き、LANでのIPを固定する。LANのネットワークをプライベートにし、ポート8787の受信を許可する。スリープを無効にし、展示期間のWindows Updateを一時停止する
  - 依存: T4-9
  - 準備ができ次第、前のPhaseの途中でも進めてよい（手順はT1-8の`CONTRIBUTING.md`の仮のサーバーの手順を参考にする）
- [x] T4-11 【ユーザー】バックエンドPCで比較スクリプトを実行し、GPU（RX480）でのQwen3-4BとE2Bの考えた時間を測る（応答時間の目標を決める材料にする）
  - 依存: T2-5, T4-10
  - メモ: 使うモデルは仕様変更（`development/261113172152_change_model_qwen3.md`）でQwen3-4Bに決めた。ここでは速度だけを測る
  - メモ: バックエンドPC（RX480・Vulkan）での考えた時間の平均は、Qwen3-4Bが約1700ms、Gemma 4 E2Bが約2800ms。返事の質は開発機と大差ない。Qwen3-4Bを使う決定は変えない
- [x] T4-12 【ユーザー】T4-7の禁止語リストと定型の返事（`config/filter.local.json`）を確かめ、必要なら足し引きする
  - 依存: T4-7

## Phase 5: 字幕と公開の準備（時間があれば）
Phaseの推奨: Sonnet・high以上
引き継ぎ: v6への仕様変更で、T5-3はT11-5に統合し、walkのW5-3・W5-5はPhase 11へ移し、W5-4・W5-6は統合した。W5-7（CI）も通過し、Phase 5の検証はすべて完了。次は`/clear`してPhase 6のT6-1から。スクリーンショットはREADMEに未掲載。ライセンスは未決
- [x] T5-1 【エージェント】機体に`CaptionOverlay`（左上の1行の字幕、長い文は末尾側）を加える
  - 依存: T4-2
  - 画面: S02f
  - 実施: Sonnet・high
  - メモ: `apps/robot/src/caption/`（`captionFor`と単体テスト、`CaptionOverlay`）。1行に入らない文は、CSS（`row-reverse`＋`overflow:hidden`＋`margin-right:auto`）で左側を切り、末尾側を出す。位置と大きさは`config`の`caption`（x・y・maxWidth・fontSize・lineHeight）。考え中は`turn_started.turn.text`、話し中は`speech.text`（読み上げの開始から終了まで）。話し中でなくなったとき・切断時に字幕を消すようにした（それまでは`currentCaption`が残り得た）。実機での見え方はW5-3
- [x] T5-2 【エージェント】バックエンドPCの自動起動の設定を書く：タスクスケジューラに、llama-server・VOICEVOX ENGINE・`apps/backend`をログオン時に起動するタスクを登録するPowerShellのスクリプトと、登録を取り消すスクリプト（`scripts/`）
  - 依存: T4-9
  - 実施: Sonnet・high
  - メモ: `scripts/register_backend_tasks.ps1`・`unregister_backend_tasks.ps1`（UTF-8のBOM付き。Windows PowerShell 5.1でも読める）。`\tekurobokun\`のフォルダに3タスク（ログオン時、`-NoExit`の見えるウィンドウ）。バックエンドは20秒遅らせる。管理者が要る。構文の検査とタスクの部品の組み立てまで確かめた（登録は管理者の操作のため未実行）
- T5-3 → T11-5に統合（v6で自動起動をランチャーに置き換えたため）
- [x] T5-4 【エージェント】マスターSVGから、機体アプリのアイコンを作る（入力ページのアイコンはT2-9で作る）
  - 推奨: Sonnet・medium以上
  - 依存: T1-5
  - 実施: Sonnet・medium
  - メモ: `scripts/gen_robot_icons.ts`（`bun run robot:icons`）で`apps/robot/src-tauri/icons/`をマスターSVGから置き換えた。`tauri icon`が書き出すAndroid・iOS用は消す。既存はTauriの初期アイコンだった
- [x] T5-5 【エージェント】CIのワークフロー（checkコマンドを呼ぶ）を作る
  - 依存: T4-9
  - 実施: Sonnet・high
  - メモ: `.github/workflows/check.yml`。`main`へのpushとプルリクエストで、windows-latestで`bun run check`。Bunは`packageManager`から。actions/checkout v7、setup-bun v2（最新を確認）。初回の実行はpush後（W5-7）
- [x] T5-6 【エージェント】READMEとGitHubのAbout欄の文案を書く（会話を記録していること、外部に送らないこと、コード署名がないことを注意事項に含める）
  - 依存: T5-1
  - 実施: Sonnet・high
  - メモ: `README.md`を作った。スクリーンショットは載せていない。GitHubのAbout欄の文案は、完了報告に書いた
- [x] T5-7 【エージェント】`CONTRIBUTING.md`に、ビルド、アイコンの生成、リリース手順を追記する
  - 推奨: Sonnet・medium以上
  - 依存: T5-4, T5-5
  - 実施: Sonnet・medium
  - メモ: `CONTRIBUTING.md`に「自動起動」「ビルド」「アイコンの生成」「リリース」を足し、字幕の設定とCI、リポジトリ構成を直した
- [x] T5-8 【エージェント】0.1.0のリリース準備をする（`CHANGELOG.md`、バージョン、`timeline.md`、`tauri build`の確認）。コミットメッセージとコマンドの提示で停止する
  - 依存: T5-6, T5-7
  - 実施: Sonnet・high
  - メモ: バージョンを0.1.0にそろえた（package.json 6件、tauri.conf.json、Cargo.toml・Cargo.lock）。`CHANGELOG.md`、`timeline.md`（261116150319）。`tauri build`は通り、MSI・NSISのインストーラーができた。`bun run check`も通過

## Phase 6: 登録とトークン
Phaseの推奨: Opus・high以上
引き継ぎ: Phase 6はW6-1〜W6-4まで通過。次はPhase 7のT7-1から。入力元の初期値が`robot`のため、Phase 7で機体のマイクの入力を実装するまでは、ターミナルの数字キーでconsoleに切り替えてから話しかける
- [x] T6-1 【エージェント】`packages/protocol`に、v6のメッセージと管理用APIの型・検証関数を足す（imple 4節。`SessionState`・`Health`・`Turn`の変更、`pair`・`listening`・`voice`・`auth_required`・`paired`・`pair_failed`・`turn_search_started`・`turn_search_done`・`history_cleared`、管理用APIの要求・応答・できごと）。単体テストを足し、3つのアプリの型の参照を新しい型に合わせる（動作はv5のまま保つ）
  - 依存: T1-4
  - 実施: Opus・high
  - メモ: 型は`packages/protocol/src/types.ts`、検証は`parse.ts`（管理用APIの応答・できごと・要求の本文の検証を含む）。登録コードの正規化、QRの中身の作成と読み取り、WebSocketの接続先は`pairing.ts`。アプリ側は、`health.stt`を常に`true`、`micPaused`を常に`false`、`Turn.via`を`text`、`hello`の`token`を`null`として、動作をv5のまま保った
- [x] T6-2 【エージェント】backendの設定にv6の項目を足す（imple 6節。`host`、`publicUrl`、`admin.port`、`inputSources`（`devices`を置き換え）、`pairing`、`stt`・`search`・`llm.models`・`dialogue`・`session`の雛形）。`.gitignore`に`data/`を足す
  - 依存: T6-1
  - 実施: Opus・high
  - メモ: `llm.models`（`main`・`sub`）と`llm.activeAlias`を足し、起動時の別名の値で`LlmConfig`を解決して渡す（対話エンジンと比較スクリプトはT8-2・T8-6で広げる）。`stt.google`の項目と`search.apiKey`は空の雛形。`inputSources.active`の既定が`robot`のため、Phase 7までは`OperatorConsole`の数字キー（1が`robot`、2以降がconsole）で切り替えないとconsoleから入力できない
- [x] T6-3 【エージェント】`DeviceAuth`を作る：登録コード（8文字・読み違えやすい文字を除く・60秒・1回限り・同時に1つ）、トークンの発行とハッシュでの保存（`data/devices.json`）、無効化、接続元ごとの失敗の制限（`CF-Connecting-IP`）。時計と乱数を差し替えられるようにして単体テストを書く
  - 依存: T6-2
  - 実施: Opus・high
  - メモ: `apps/backend/src/device_auth.ts`（`DeviceAuth`、`FileDeviceStore`・`MemoryDeviceStore`）。失効したコード・差し替えられたコードは`expired`、使用済みと間違いは`invalid`（機体は両方を「古いコード」と出す）。`unknown_device`はコードを推測する手がかりにならないため失敗に数えない。同じ名前で登録し直しても前のトークンは自動で無効にしない（一覧から解除する）。接続元の取り出し（`CF-Connecting-IP`）は`Server`で行う（T6-5）
- [x] T6-4 【エージェント】`AdminApi`（`127.0.0.1:8788`。状態、登録コードの発行、端末の一覧と無効化、`/admin/events`）と、開発用のCLI（`bun run admin`の`status`・`pair`・`exchange`・`devices`・`revoke`）を作る。`pair`のQRのSVGは`zxing-wasm/writer`で書き出す（使えるかを確かめ、使えなければ代わりを選んで実施メモに書く）。`OperatorConsole`の`p`で登録コードを表示する
  - 依存: T6-3
  - 実施: Opus・high
  - メモ: `apps/backend/src/admin_api.ts`（Hostが127.0.0.1・localhostでない要求と、Originが手元でない要求を403で断る。DNSリバインディングと別のサイトからの要求への対策）、`scripts/admin.ts`、`scripts/lib/qr_svg.ts`。`zxing-wasm/writer`（3.1.7）でQRのSVGを書き出せた。既定ではWASMをCDNから取るため、`node_modules`のWASMを`wasmBinary`で渡す。端末の一覧は`GET /admin/status`の`devices`から出す。入力元・マイク・リセット・モデルの別名のAPIはT7-1・T8-2・T8-4で足す
- [x] T6-5 【エージェント】`Server`をトークンでの接続にする：公開用ポートの待ち受け先を設定から読む、`hello`のトークンの検証、未登録の接続には`auth_required`を送って`hello`・`pair`以外を捨てる、`pair`の処理、無効化した端末の接続を切る
  - 依存: T6-4
  - 実施: Opus・high
  - メモ: 登録済みの接続だけに配信する（未登録の接続はトピックを購読しない）。トークンの役割・consoleの名前が`hello`と違えば`invalid`。`paired`のあと、端末は同じ接続でトークン付きの`hello`を送り直す。無効化はclose code 4001で切る。`bun run admin exchange`で、スタブのバックエンドに機体として登録できることを確かめた
- [x] T6-6 【エージェント】consoleに登録を加える：`Link`のトークン付きの`hello`とトークンの保存、`auth_required`でS01i、`PairForm`（登録コードの入力行）。S01iの文言（`pair.console_*`ほか）を辞書へ移す
  - 依存: T6-5
  - 画面: S01i
  - 実施: Opus・high
  - メモ: `apps/console/src/pair_form.ts`・`token_store.ts`（トークンは端末名ごとに`localStorage`の`tekurobokun.token.{device}`。使えなければメモリ）、`link.ts`（`paired`で保存して同じ接続で`hello`を送り直す。`invalid`・`revoked`で保存したトークンを消す）。モックに登録の失敗の文言がないため、失敗したら入力を消すだけにした（文言を足すなら仕様変更）。ブラウザでの見た目はW6-2・W6-4
- [x] T6-7 【エージェント】機体アプリのTauriを2.12以降に上げ、`on_permission_request`でカメラとマイクの要求だけを許可する（版とAPIは、インストール済みの版と公式ドキュメントで確かめる）
  - 依存: T1-3
  - 実施: Opus・high
  - メモ: tauri 2.12.7（tauri-build 2.7.6、wry 0.57.3）、`@tauri-apps/api`・`@tauri-apps/cli` 2.12.4、tauri-plugin-opener 2.7.3。インストール済みのソースで`tauri::Builder::on_permission_request(|webview, kind| PermissionResponse)`を確かめ、`Camera`・`Microphone`だけ`Allow`、ほかは`Deny`（Rustの単体テストつき）。実際のカメラ・マイクの許可はW6-4・W7-9で確かめる
- [x] T6-8 【エージェント】機体に登録を加える：`RobotLink`のトークンとURLの保存とトークン付きの接続（開発用に`config.local.json`の`backend.url`・`backend.token`）、`PairingScanner`（`zxing-wasm/reader`を同梱、カメラの全面表示と枠、成功・古いコードの表示）。S02gの文言（`pair.robot_*`）を辞書へ移す。生成したQRの画像を読む単体テストを書く
  - 依存: T6-5, T6-7
  - 画面: S02g
  - 実施: Opus・high
  - メモ: `apps/robot/src/link/credentials.ts`（接続先とトークンを`localStorage`に保存。`config.local.json`の`backend.url`・`backend.token`の両方があれば優先）、`RobotLink`（QRの接続先が違えばつなぎ直して`pair`、断られたコードは送り直さない）、`apps/robot/src/pairing/`（`PairingScanner`、`qrReader`と、`zxing-wasm/writer`で作ったQRを読む単体テスト）。WASMはViteの`?url`で同梱し、`locateFile`で差し替えた（ビルドで`zxing_reader-*.wasm`が出ることを確認）。`config.default.json`の`backend.url`は`null`にした（未登録なら起動時からS02g）。未登録の判定は接続の有無より先にした（接続先がないと切断扱いでS02eになるため）。`pair_failed`はどの理由でも「古いコード」を出す。カメラでの読み取りはW6-4
- [x] T6-9 【エージェント】`CONTRIBUTING.md`に、登録の仕組み、開発用の管理CLI、開発機での登録の手順（カメラのない場合を含む）、`data/`を書く
  - 推奨: Sonnet・medium以上
  - 依存: T6-6, T6-8
  - 実施: Opus・high
  - メモ: 「端末の登録」の節（仕組み、`data/`、管理用API、管理CLI、開発機での登録、LANから試すとき）を足し、機体アプリ・スタブ・端末名と入力元・設定の表（v6の項目）・リポジトリ構成を直した。「バックエンドPC（本番）」「展示当日の運用」はv5の手順のままで、Phase 11で書き直す旨を書いた

## Phase 7: 機体のマイクで話す
Phaseの推奨: Opus・high以上
引き継ぎ: Phase 7の検証（W7-1〜W7-10）はすべて通過。次は`/clear`してPhase 8のT8-1から。`whisper-server`は`--vad -vm`付きで起動する（CONTRIBUTINGの手順）。`logprobThreshold`（−0.3）は1人の声の7件で決めたため、会場で発話が`low_logprob`で捨てられたら下げる。W7-4で合成した雑音のWAV7件と、機体として`voice`を送る使い捨てのスクリプト（`drive.ts`。`--token`・`--bench`・`--speech`・`--noise`・`--rounds`）は、バックエンドPCの`data/w74_noise/`（Git管理外）にある
- [x] T7-1 【エージェント】`InputSourceRegistry`を作り、`InputDeviceRegistry`を置き換える：入力元（`robot`と設定のconsole）、有効な1つ、マイクの一時停止。管理用APIの`input-source`・`mic`と、`OperatorConsole`の数字キーを合わせる。`status`に`inputSource`・`micPaused`を出す
  - 依存: T6-5
  - 実施: Opus・high
  - メモ: `apps/backend/src/input_sources.ts`（`devices.ts`は削除）。`PUT /admin/input-source`・`/admin/mic`は204、一覧にない入力元と形の違う本文は400。できごと（`input_source`・`mic`）は、APIとターミナルのどちらから切り替えても出るよう、`InputSourceRegistry`の通知から出す。`OperatorConsole`に`m`（マイクの一時停止・再開）、状態の1行に`mic`・`stt`を足した。管理CLIに`source`・`mic`を足した
- [x] T7-2 【エージェント】`SpeechRecognizer`を作る：`StubSpeechRecognizer`（WAVの長さに応じた決まった文。短すぎれば空）と`GoogleSpeechRecognizer`（V2 `Recognize`、ja-JP、サービスアカウントの鍵からのアクセストークン、時間切れ）、`health.stt`への反映。ja-JPに対応するモデルとリージョンをLocations APIで一覧にするスクリプト（`scripts/stt_locations.ts`）。APIの形は公式ドキュメントで確かめる
  - 依存: T6-2
  - 実施: Opus・high
  - メモ: `apps/backend/src/stt/`（`engine.ts`・`stub.ts`と`stub_utterances.json`・`google.ts`・`google_auth.ts`）。認証はWebCryptoでJWT（RS256）に署名して交換し、期限の1分前まで使い回す（ライブラリなし）。`health.stt`はLocations APIのget（課金なし）で問い合わせ、成功は1分使い回す。Googleの設定が足りなければ`stt`はつねに`false`で起動時に警告。スタブは`r`で止める。WebFetchが使えず公式の参照ページを全文で読めなかったため、本文の項目名（`config.autoDecodingConfig`・`languageCodes`・`model`・`content`、応答の`results[].alternatives[].transcript`、Locationsの`metadata.languages.models[言語].modelFeatures[モデル].modelFeature[]`）は検索で得た公式の要約と既知の形による。T7-6で実際のAPIで確かめる（`bun run stt:locations --json`）。データロギングはリクエストの項目ではなくプロジェクトの設定（コンソール）でオプトインするものと読めたため、`stt.google.dataLogging`は記録として持つだけにした
- [x] T7-3 【エージェント】`ConversationSession`に聞き取り中と音声の発話を加える：`listening`の状態、`voice`の受け付けの判定（入力元・状態・マイクの一時停止）、STT→禁止語→1回目、空なら`idle`、STTの失敗。会話ログの項目（`kind`・`source`・`via`・`stt`・`error: "stt_unavailable"`。v5の行も読めること）
  - 依存: T7-1, T7-2
  - 実施: Opus・high
  - メモ: 機体の声は、入力元が`robot`・マイクが一時停止でない・STT・LLM・VOICEVOXがすべて応答しているときだけ受け付ける（`listening: true`も同じ条件）。STTの間も`listening`のまま（2つ目の声と取り消しは無視）。`listening`のまま20秒`voice`が来なければ`idle`（`DEFAULT_LISTENING_TIMEOUT_MS`。設定には出していない）。入力元・マイク・応答の有無が変わったときと機体の切断で、聞き取り中なら`idle`に戻す（`inputConditionsChanged`）。STTの間にLLMが落ちたら、文字にした発言を`llm_unavailable`で残す。`stt_unavailable`の行（入力が空）は表示用の履歴に戻さない。`rawFirst`・`search`・`model`・`antiLoop`はT8-3・T8-4で足す
- [x] T7-4 【エージェント】機体に`VoiceCapture`を作る：`VoiceDetector`（`SileroDetector`は`@ricky0123/vad-web`のモデルとWASMを同梱、`LevelDetector`）、聞く条件（待機中・入力元・マイクの一時停止・再生中と余裕の時間）、`listening`・`voice`の送信、16kHzモノラルのWAV、最大の長さでの打ち切り。聞き取り中の顔（S02h）と、その文言を辞書へ移す
  - 依存: T7-3
  - 画面: S02h
  - 実施: Opus・high
  - メモ: `apps/robot/src/voice/`（`VoiceCapture`・`listenGate`・`VoiceDetector`・`SileroDetector`・`LevelDetector`と`LevelSegmenter`・`capture.worklet.js`・`wav.ts`）。`@ricky0123/vad-web` 0.0.31（onnxruntime-web 1.31.1）、モデルは`v5`。vad-webは決まったファイル名で読むため、`vite.config.ts`のプラグインでモデル・ワークレット・ORTのWASMとmjsを`/vad/`に名前を変えずに出す（開発サーバーでも配ることを確かめた。WASMは約15MB）。ORTは1スレッド。マイクは1回だけ開き、止めている間も閉じない。声と判断したら（`onSpeechRealStart`）`listening: true`、`voice`を送ったら結果（聞き取り中から別の状態）が届くまで聞かない（届かなければ20秒で戻す）。STTの応答の有無は、入力元が`robot`のときだけS02eの判定に使う。聞き取り中の目の半径は`facial.eyes.listeningInnerRadius`（96。モックの値）。S02hは文字を出さない画面のため、辞書へ移す文言はない。設定の`voice`に`minSpeechMs`・`preSpeechPadMs`を足した。走行中の停止はPhase 9。実際のマイクでの動きはW7-5
- [x] T7-5 【エージェント】consoleに、ログの表示専用（S01h）を加える：入力元による表示の切り替え（自分なら入力ページ、他のconsoleならS01g、`robot`ならS01h）、`(mic)`の印、状態行の「聞いています」「マイク停止中」、S01f・S02eの判定に`health.stt`を足す。その文言を辞書へ移す
  - 依存: T7-3
  - 画面: S01h, S01f
  - 実施: Opus・high
  - メモ: `notice.ts`（入力元が`robot`ならS01gにせず、STTが落ちていればS01f。consoleが入力元ならSTTは見ない）と`isViewOnly`、`main.ts`（S01hでは入力欄を隠してキーボードを閉じ、ログをタップしてもフォーカスしない。下端に`# console.locked`の行）、`LogView`の`(mic)`、`StatusLine`の`listening_voice`・`mic_paused`（待機中・聞き取り中は「聞いています」、一時停止中は「マイク停止中」、考え中・話し中はそのまま）。S02eの判定はT7-4で足した。辞書に`status.listening_voice`・`status.mic_paused`・`console.locked`・`console.heard_mark`を移した（`status.hearing`はS01hで使わないため移していない）。検索の行・区切りの行はT8-5
- T7-6 → 廃止（v7でGoogle STTをやめ、`whisper-server`にしたため。T7-8で置き換える）
- T7-7 → T7-18へ移動
- [x] T7-8 【エージェント】`WhisperSpeechRecognizer`を作り、`GoogleSpeechRecognizer`を置き換える：`whisper-server`の`/inference`をHTTPで呼ぶ（WAVをmultipartで送る、日本語に固定・翻訳しない、時間切れ）、決まり文句の一覧との全体の一致と音声なしの判断で空の発話にする（捨てた理由を標準出力へ）、`health.stt`の確かめ方。設定の`stt`を`provider`（`whisper`・`stub`）と`whisper`（`url`・`language`・`hallucinations`・`noSpeechThreshold`）に替える。Google STTの実装（`google.ts`・`google_auth.ts`）、`scripts/stt_locations.ts`とそのテスト、`package.json`の`stt:locations`、設定の`stt.google`を消す。偽の`whisper-server`で単体テストを書く。項目名と応答の形、受け口は、v1.9系のソースとREADMEで確かめる
  - 依存: T7-3
  - 実施: Opus・high
  - メモ: `apps/backend/src/stt/whisper.ts`。v1.9.5の`examples/server/server.cpp`で確かめ、`/inference`へ`file`・`language`・`translate=false`・`response_format=verbose_json`・`no_speech_thold`・`no_language_probabilities=true`を送り、応答の`text`と`segments[].no_speech_prob`を使う。`health.stt`は`GET /health`（読み込み済みで200、読み込み中は503）。捨てる理由は`empty`（前後の空白・句読点・記号を除いて空）・`no_speech`（すべての区切りで確率がしきい値を超える）・`hallucination`（NFKCで揃え空白・句読点・記号を除いて全体が一致）。比較スクリプト用に`transcribe`（捨てる前の文と理由）と`discardCounts`を持つ。`unavailableRecognizer`は使わなくなったため消した。`config/backend.local.json`（Git管理外）の`stt`は`provider: "google"`の既定値の写しだったため消した。CONTRIBUTINGの設定の表のGoogleの記述はT7-18で直す
- [x] T7-9 【エージェント】`scripts/setup_whisper.ps1`を作る：版を固定してwhisper.cppのソースを取り、`-DGGML_VULKAN=ON`でビルドする（開発機ではVulkanなしのCPU版も選べる）。比較するモデル（large-v3-turbo q5_0・q8_0、日本語向けのもの）を取得する。置き場所はリポジトリの外で、llama.cppとは別のフォルダ。開発機でCPU版をビルドし、`whisper-server`がポート8081で起動することを確かめる
  - 実施: Sonnet・high
  - メモ: `scripts/setup_whisper.ps1`（UTF-8のBOM付き）。既定の置き場所は`$HOME\tekurobo_servers\whisper.cpp`（`src`・`build-{cpu,vulkan}`・`bin\{cpu,vulkan}`・`models`）。v1.9.5を`git clone --depth 1 --branch`で取り、静的リンク（`-DBUILD_SHARED_LIBS=OFF`）で`whisper-server`だけをビルドして`bin\`へ置く。CMakeはPATHか、vswhereで探したVisual Studio付属のもの。`-Backend vulkan`はVULKAN_SDKがなければ止まる。モデルはlarge-v3-turbo q5_0・q8_0とkotoba-whisper-v2.0 q5_0（日本語向け。取得元はHugging Faceで、ファイルの存在とサイズを確認）。開発機でCPU版をビルドし、q5_0で`whisper-server`がポート8081で起動して`/health`が200になり、`/inference`で日本語が文字になることまで確かめた（Vulkan版のビルドはバックエンドPCのT7-20）。開発機にはGemma 4 E2Bの予備が8081でぶつかるため、E2Bの予備のポートを8082に直した（CONTRIBUTING・`bench.default.json`）
  - 推奨: Sonnet・high以上
  - 依存: T7-8
- [x] T7-10 【エージェント】音声認識の比較スクリプト（`scripts/bench_stt.ts`）を作る：録音のセット（`data/stt_bench/`の16kHzモノラルのWAVと正解の文。無音・雑音だけの録音を含められる）を、設定の`stt.bench`のモデルごとに`whisper-server`を起動し直して流し、認識結果・正解との文字の誤り率・かかった時間・捨てた数（理由別）を一覧にする。誤り率の計算に単体テストを書く
  - 実施: Sonnet・high
  - メモ: `scripts/bench_stt.ts`（`bun run bench:stt`）。計算は`scripts/lib/stt_bench.ts`（NFKCで揃え空白・句読点・記号を除く文字の編集距離、誤り率＝誤りの合計÷正解の文字数の合計、モデルごとの集計）で、単体テストつき。設定`stt.bench`（`executable`・`modelsDir`・`extraArgs`・`models`）を足した（実行ファイルとフォルダは`--exe`・`--models-dir`でも渡せる）。モデルごとに`whisper-server`を`stt.whisper.url`のポートで起動し、最初の1回を測らず、`WhisperSpeechRecognizer.transcribe`で流す。1回の上限は`--timeout-ms`（初期値60000。本番の`stt.timeoutMs`とは別）、`--gpu-memory`で専用GPUメモリ（Windowsの性能カウンター）の増分も測る。結果は`logs/bench/{日時}_stt.md`（要約、無音・雑音の録音に出た文＝決まり文句の候補、録音ごと）。SAPIの日本語音声で作った録音3件（発話2・無音1）をCPU版で流し、誤り率・捨てた理由・無音の幻覚（「ご視聴ありがとうございました」を`hallucination`で捨てた）まで一覧になることを確かめた（CPUでは1回約25秒）
  - 推奨: Sonnet・high以上
  - 依存: T7-8
- T7-11 → T7-19へ移動
- T7-12 → T7-21へ移動
- T7-13 → T7-22へ移動
- T7-14 → T7-24へ移動
- T7-15 → T7-25へ移動
- T7-16 → T7-20へ移動
- T7-17 → T7-23へ移動
- [x] T7-18 【エージェント】`CONTRIBUTING.md`に、音声認識の設定（`whisper-server`の準備と`setup_whisper.ps1`、モデルの置き場所、ポート、決まり文句としきい値）、比較スクリプト（録音のセットの作り方を含む）、機体の音声入力の設定（検出の方式とパラメータ、半二重）を書く。「バックエンドPC（本番）」を、自宅のLANで動かす手順に書き直す（GPUのドライバー、Vulkan SDKとVisual Studio、Vulkan版のllama-serverと`whisper-server`、モデル、各サービスを手で起動する順（`llm.main` → `stt`、VOICEVOX → backend）、`host`・`publicUrl`をLANにして機体とconsoleを登録する手順、開発機とバックエンドPCの間のGitでの受け渡し）。Google STTの記述を消す（T11-1の一部を統合）
  - 実施: Sonnet・high
  - メモ: `CONTRIBUTING.md`に、「音声認識の比較」「whisper-server（whisper.cpp）」（`setup_whisper.ps1`、置き場所、モデル、ポート、決まり文句としきい値、開発機のCPUが遅いこと）、動作確認のコマンド、機体アプリの「音声入力」（検出の方式、区切り、半二重）と`voice`の設定の表、設定の表の`stt`を足し、Google STTの記述はなかったため消す作業はなかった。「バックエンドPC（本番）」を、自宅のLANで動かす手順に書き直した（GPUドライバー、Vulkan SDK、Visual Studio、Vulkan版のllama-serverと`whisper-server`、モデル、手で起動する順、`host`・`publicUrl`、機体とconsoleの登録、開発機とバックエンドPCの間のGit）。「自動起動」「展示当日の運用」はv5のままで、Phase 10・11で書き直す旨を書いた。Vulkan SDK・Visual Studio・Vulkan版の手順は、開発機で実行できないため未確認（T7-20で確かめる）
  - 推奨: Sonnet・medium以上
  - 依存: T7-4, T7-5, T7-9, T7-10
- [x] T7-19 【ユーザー】バックエンドPCを準備する（手で行うもの）：RX 5700 XTとAMDのドライバー、Vulkan SDK、Visual Studio（C++のビルドツール）、Git・Bun・Claude Code、リポジトリのclone。開発機の作業をコミット・pushし、バックエンドPCでpullする（T11-2の一部を統合）
  - 依存: T7-18
- [x] T7-20 【エージェント】（バックエンドPCで）`setup_whisper.ps1`でVulkan版の`whisper-server`をビルドし、比較するモデルを置く。Vulkan版のllama-server、Qwen3-8B Q4_K_M・Qwen3-4B Q4_K_M・Qwen3.5-9B Q4_K_M・Qwen3.5-4B、VOICEVOX ENGINE 0.25.2を置き、`config/backend.local.json`（`host`・`publicUrl`をLAN、実際のLLM・`whisper-server`・VOICEVOX）を書く。CONTRIBUTINGの手順で各サービスを起動し、`bun run admin status`で`health`がすべて`true`になることを確かめる。手順の食い違いはCONTRIBUTINGを直す（T11-2の残りを統合）
  - 実施: Sonnet・high
  - メモ: バックエンドPC（IP `192.168.11.25`）で、`setup_whisper.ps1`によるv1.9.5のVulkan版のビルドとモデル3つの取得が通り、`whisper-server`はGPU（RX 5700 XT、Vulkan0）で動き、SAPIの音声で作った日本語のWAVが約3.7秒（初回）で文字になった。llama-serverはb8884（Vulkan）が置いてあり、Qwen3-8B・Qwen3-4B・Qwen3.5-9B・Qwen3.5-4Bの4つが全層GPUに載って返事が返ることを確かめた（Downloadsの3つを`models\`へコピー。Qwen3-4Bは既存）。Qwen3-8B＋`whisper-server`で専用GPUメモリ約6.6GB（推論前）。VOICEVOXは0.26.1が置いてあったため、`voicevox_0.26.1`に名前を変え、0.25.2をCPU版で置き直した（`/version`が`"0.25.2"`、話者74あり）。`config/backend.local.json`（`host: 0.0.0.0`・`publicUrl: http://192.168.11.25:8787`・`stt.bench`の実行ファイルとモデルのフォルダ）と`config/bench.local.json`（4モデルの接続先）を書いた。CONTRIBUTINGの手順どおりに起動し、`bun run admin status`で`llm`・`tts`・`stt`が`up`（`robot`は機体がつながるまで`disconnected`）、`http://192.168.11.25:8787/?device=tablet`が200で開くことを確かめた。直した食い違い：VOICEVOXの7zは`windows-cpu`フォルダに展開される（CONTRIBUTING）、LLMのモデルの表（Qwen3.5の2つを足した）、`bench`の接続先（`qwen3-8b`が既定になく、`bench.local.json`が要る）、`setup_whisper.ps1`のコメントの`\t`が改行文字になっていた。**未実施（管理者権限が要る）**：ネットワークのプロファイルが「パブリック」のまま、ポート8787の受信規則がなく、スリープも未確認のため、T7-21の前に準備の11・12を実行する（LANの別端末からの到達は未確認）
  - 推奨: Sonnet・high以上
  - 依存: T7-19
- [x] T7-21 【ユーザー】機体の実機を準備する：機体アプリのビルドとインストール、バックエンドPCの`bun run admin pair`のQRを機体のカメラで読んで登録する（T11-6の一部）
  - 依存: T7-20
- [x] T7-22 【ユーザー】録音のセットを作る：機体のマイクで、来場者が言いそうな発話（自分の声。正解の文つき）と、無音・生活音や雑音だけの録音を、16kHzモノラルのWAVで`data/stt_bench/`（バックエンドPC）に置く（録音の道具は問わない）
  - 依存: T7-21
- [x] T7-23 【エージェント】（バックエンドPCで）比較スクリプトを流し、モデルごとの誤り率・時間・専用GPUメモリ・捨てた数と、決まり文句として捨てるべき誤認識の例を報告する。llama-server（Qwen3-8B）を載せた状態でも時間とメモリを測る
  - 推奨: Sonnet・medium以上
  - 実施: Sonnet・high
  - メモ: 録音7件（発話7件・無音や雑音0件）で、`logs/bench/261121054023_stt.md`（whisper-serverのみ）と`261121054159_stt.md`（Qwen3-8B Q4_K_M・文脈4Kを載せた状態）の2回。結果（Qwen3-8B載せ）：large-v3-turbo-q5_0は誤り率2.3%・中央値1411ms・GPUメモリ+664MB、q8_0は2.3%・1516ms・+961MB、kotoba-whisper-v2.0-q5_0は4.5%・751ms・+663MB。捨てた数はどれも0。誤りは「何ですか?」（正解は「なんですか」）が全モデルで、kotobaは「テクロボ君」（「くん」）も。llama単体の専用GPUメモリは約5.93GB、q5_0を足して約6.6GB・q8_0で約6.9GB（8GBに収まる）。時間はllamaの有無でほぼ変わらない（順番に動かしたため、同時に推論したときの競合は測っていない）。**録音に無音・雑音がなく、決まり文句の候補・`noSpeechThreshold`・「無音で文が出た」は測れていない**。T7-24で決めるには、無音・生活音・雑音の録音を足して流し直す必要がある
  - 依存: T7-10, T7-22, T7-20
- [x] T7-24 【ユーザー】T7-23の結果から、音声認識のモデル、捨てる決まり文句の一覧、音声なしのしきい値を決め、`config/backend.local.json`に書く（エージェントに書かせてもよい）
  - 依存: T7-23
  - メモ: モデルは`large-v3-turbo-q5_0`に決めた（誤り率2.3%・GPUメモリ+664MB。q8_0と誤り率が同じでメモリが小さい）。決まり文句の一覧と`noSpeechThreshold`（0.6）は、無音・雑音の録音で測れていないため、調整せず初期値のまま。モデルは`whisper-server`の起動引数（CONTRIBUTINGの手で起動する手順がすでにq5_0）で決まり、`stt.whisper`にモデルの項目はないため、`backend.local.json`に書くものはなかった。無音・雑音の録音で決まり文句が出たら、W7-4以降で見直す
- [x] T7-25 【ユーザー】機体の実機で、マイクの機材と、無音検出の方式とパラメータを決め、機体の`config.local.json`に書く（T11-7の一部）
  - 依存: T7-24
  - メモ: マイクはWebカメラ（Microsoft LiveCam 720p）に内蔵のもの。検出の方式は`silero`（初期値のまま）。パラメータ（`silenceMs`・`minSpeechMs`・`preSpeechPadMs`・`halfDuplexGraceMs`・`maxUtteranceMs`）は初期値のままで、`config.local.json`に書く項目はない。Silero VADの実際の動き（`/vad/`の読み込みとマイク）は未確認で、W7-9で確かめる。調整が要ればそこで行う
- [x] T7-26 【エージェント】（バックエンドPCで）`WhisperSpeechRecognizer`の捨てる条件を直す：`noSpeechThreshold`・理由`no_speech`・送る項目`no_speech_thold`をやめ、すべての区切りの`avg_logprob`が`stt.whisper.logprobThreshold`（仮の初期値−0.3）を下回ったら`low_logprob`で空にする。VADありの`whisper-server`（`--vad -vm`）が音声の区間を見つけなかったときの応答の形を、v1.9.5のソースと実際の応答で確かめ、空の発話になるようにする。偽の`whisper-server`の単体テストを直す。比較スクリプト（`bench_stt.ts`）の理由別の列、録音ごとの`avg_logprob`（最小）、`stt.bench.vadModel`（指定があれば`--vad -vm`を付けて起動）。checkコマンドが通る
  - 依存: T7-8, T7-10
  - 実施: Opus・high
  - メモ: VADが区間を見つけないと、v1.9.5の`whisper_full`が`result_all`を空にして0を返し、応答は`{"text":"","segments":[]}`（実際の応答でも、デジタル無音・−30dBの白色雑音・クリック音・ブラウン雑音がこの形）で、`empty`で捨てる。`-p`（`n_processors`）を2以上にすると、`whisper_full_parallel`が結果を消さずに返し前回の文が残るため、`-p`は付けない。`avg_logprob`は数でなければ（トークン0個のnullなど）判断しない。`low_logprob`は「すべての区切りが下回る」ため、録音を捨てるかは区切りの最大で決まる。比較スクリプトの録音ごとの列は「最小〜最大」（1区切りなら1つの値）にし、要約に「発話の下端」（発話の録音ごとの最大の最小）と「雑音の上端」（文が出た無音・雑音の最大の最大）を足した。`--no-vad`と`--logprob-threshold`（設定の代わりのしきい値）も足した。起動時の表示は`logprob < -0.3`
- [x] T7-27 【エージェント】（バックエンドPCで）`setup_whisper.ps1`でVADのモデル（`ggml-silero-v6.2.0.bin`。Hugging Faceの`ggml-org/whisper-vad`）を取得できるようにし、取得する。`CONTRIBUTING.md`の`whisper-server`の起動（開発機とバックエンドPCの手で起動する手順）に`--vad -vm`を足し、決まり文句としきい値の説明、捨てた結果の出力の例、設定の表、比較スクリプトの説明を直す。「Phase 9までは手で起動」を「ランチャー（Phase 10）までは手で起動」にする
  - 推奨: Sonnet・medium以上
  - 依存: T7-26
  - 実施: Opus・high
  - メモ: `setup_whisper.ps1`に`-VadModels`（既定`silero-v6.2.0`、比べる用に`silero-v5.1.2`も。空の配列で取らない）を足し、モデルと同じ`models\`へ取る。起動の例にも`--vad -vm`を足した。バックエンドPCで、`-SkipBuild -Models @()`で取得（885,098バイト。手で取った同じファイルとハッシュが一致）、2回目は取得済みと表示されることを確かめた。CONTRIBUTINGは、設定の表（`logprobThreshold`・`stt.bench.vadModel`）、比較スクリプト（`--no-vad`・`--logprob-threshold`、VAD、要約の列、しきい値の決め方）、`whisper-server`の節（VADのモデルの表、起動の`--vad -vm`、`-p`を付けないこと、捨てる3つの段の説明、`no_speech_prob`が使えないこと、出力の例）、手で起動する手順を直した
- [x] T7-28 【エージェント】（バックエンドPCで）W7-4で合成した無音・雑音7件を、空の`.txt`つきで`data/stt_bench/`に置く（名前は`noise_`で始める）。VADありで比較スクリプトを流し、発話を捨てずに無音・雑音を捨てる`logprobThreshold`（と、要ればVADのしきい値）を決め、`config/backend.default.json`の初期値（とCONTRIBUTINGの起動オプション）に書いて報告する
  - 推奨: Sonnet・high以上
  - 依存: T7-27
  - 実施: Opus・high
  - メモ: 7件を`data/stt_bench/noise_*.wav`と空の`.txt`で置き、large-v3-turbo-q5_0で2回流した（`logs/bench/261121070058_stt.md`がVADあり、`261121070134_stt.md`がVADなし）。VADあり（`-vt`は既定0.5）：雑音7件すべて`empty`（1件約10ms）、発話7件は捨てず、誤り率2.3%（VADなしと同じ）、専用GPUメモリ+668MB（T7-23のVADなしは+664MB）。VADなし：「はい」4件の`avg_logprob`は−0.394〜−0.851で`low_logprob`、「ご視聴ありがとうございました」3件（−0.041〜−0.273）は`hallucination`、発話の下端は−0.149（VADありでは−0.160）。`logprobThreshold`は−0.3のまま（雑音側に約0.09、発話側に約0.14の余裕）、VADのしきい値は既定のままとし、`backend.default.json`は変更なし（T7-26で−0.3を書き済み）。CONTRIBUTINGに決めた値と根拠を書いた（起動オプションは`--vad -vm`だけ）。発話は1人の声の7件だけのため、会場で`low_logprob`が発話に出たら下げる

## Phase 8: 調べて答える・話を広げる
Phaseの推奨: Opus・high以上
引き継ぎ: Phase 8は完了（T8・W8はすべて通過。W8-4の問題は`261121084904_fix_phase8.md`で修正）。次はPhase 10。残り：検索した回の2回目が約9〜12秒かかる（llama-serverのプロンプト処理が約110トークン/秒）こと、台本で会話が続くと雑談でも検索することがある（`logs/bench/261121085514.md`）ことは、さしあたりそのまま
- [x] T8-1 【エージェント】`WebSearcher`を作る：`StubWebSearcher`（決まった抜粋。失敗も再現できる）と`TavilyWebSearcher`（RESTを直接呼ぶ。`search_depth: basic`、件数、時間切れ、無料枠の使い切りを含む失敗の区別）、今月の回数（`data/usage.json`、月はJST）、管理用APIの`status`の`searchCount`。APIの形は公式ドキュメントで確かめる
  - 依存: T6-2
  - 実施: Opus・high
  - メモ: `apps/backend/src/search/`（`engine.ts`・`tavily.ts`・`stub.ts`・`usage.ts`）。Tavilyは公式のリファレンスで確かめた（`POST https://api.tavily.com/search`、Bearer、エラーは401・429・432・433・434）。失敗の理由は`quota`（432・433）・`rate_limited`（429・434）・`unauthorized`・`no_api_key`・`timeout`・`network`・`http`・`bad_response`。回数は、断られた応答（401・429・432〜434）を除いて送った要求を数える（時間切れ・5xxは多めの側に数える）。スタブの回数は`data/stub/usage.json`。スタブは検索語に「しっぱい」でエラー、「つかいきり」で使い切りを再現する。無料枠を超えたときの挙動はドキュメントに明記がないため、T8-7で確かめる
- [x] T8-2 【エージェント】`DialogueEngine`を広げる：1回目のスキーマに`search`、`replyWithResults`（結果の抜粋つきの2回目、検索の失敗時の指示）、モデルの別名ごとの設定と`PUT /admin/llm-model`、人格プロンプトの組み立て（`config/persona_self.md`→`config/persona.md`。`persona_self.md`は見出しだけの雛形を置く）
  - 依存: T7-3
  - 実施: Opus・high
  - メモ: 文面は`apps/backend/src/dialogue/`の`reply_format.md`（1回目。`search`の意味と、検索するときの`say`は前置き）・`reply_format_final.md`（2回目）・`search_results.md`・`search_failed.md`・`anti_loop.md`。組み立ては、人格（`persona_self.md`→`persona.md`）→（antiLoop）→形式→（2回目）結果。結果は1件300文字で切り、0件は失敗と同じ指示。見出しだけのファイルは、ないものとして起動時に知らせる。1回目の`search`は`anyOf`（文字列かnull）で必須。時間切れは`LlmTimeoutError`。`bun run admin model main|sub`を足した。`config/persona.md`には、まだ「返事の形式」（`search`なし）と「インターネットにつながっていない」が残っており、1回目の形式・検索と食い違う（T8-13でユーザーが直す）
- [x] T8-3 【エージェント】`ConversationSession`に調べ中を加える：前置きの`say`の合成と並行の検索、前置きの再生と検索の両方を待って2回目、1ターンに1回、`turn_search_started`・`turn_search_done`、ログの項目（`search`・`rawFirst`・`model`）、LLMの時間切れで`/admin/events`に`llm_timeout`
  - 依存: T8-1, T8-2
  - 実施: Opus・high
  - メモ: 前置きと返事は同じ`turnId`で送り、返事の文の番号は前置きの続きから振る（前置きの最後の文の`playback_done`で前置きを終え、返事の最後の文で`idle`）。前置きは機体あり・VOICEVOXが応答しているときだけ送る。`turn_replied`・`Turn.reply`の`thinkingMs`は2回目、ログの`thinkingMs`は1回目と2回目の合計。前置きが禁止語に当たったら検索しない。2回目の失敗は検索の情報つきで`llm_unavailable`。ログを読み戻すとき、検索した行は`rawFirst`から前置きを読んで`Turn.search`も戻す。v7までの行は`rawFirst`・`search`・`model`をnull、`antiLoop`をfalseとして読む。機体は、まだ`speaking`のときだけ音声を受け付けるため、前置きの再生はT8-5で足す
- [x] T8-4 【エージェント】質問のループを防ぐ指示（直近の返事が続けて質問で終わったら指示を足す、ログの`antiLoop`）と、履歴の区切り（だれも話さない時間での自動の区切り、管理用APIの`reset`、`history_cleared`、ログの`ClearEntry`、起動時の読み込み）を加える
  - 依存: T8-3
  - 実施: Opus・high
  - メモ: 判定は`dialogue/anti_loop.ts`（末尾の空白・閉じかっこを除いて`？`・`?`で終わるか。比較スクリプトも使う）。区切りのタイマーは、待機中に入るたびに（LLMに渡す履歴があるときだけ）かけ直し、聞き取り中・考え中に入ると止める（聞き取りを取り消して待機中に戻ったら、そこから数え直す）。`reset`はどの状態でも受け付け、考え中・調べ中の発言も以後のLLMの履歴に入れない（区切りの世代で判定）。どちらも`/admin/events`に`reset`（`detail`は`idle`・`manual`）を出す。`bun run admin reset`を足した。起動時の読み込みでは、区切りの行を飛ばす（表示用の履歴に区切りは戻さない）
- [x] T8-5 【エージェント】機体の調べ中（S02i。前置きの再生後はLOADINGで字幕に検索語）と、consoleの検索の行・区切りの行・状態行の「調べています」（S01hと入力ページの両方）を加える。その文言を辞書へ移す
  - 依存: T8-4
  - 画面: S02i, S01h
  - 実施: Opus・high
  - メモ: 機体は`speaking`に加えて`searching`でも音声を受け付け、`searching`は再生中ならSPEAKING、それ以外はLOADINGで字幕に`face.search_line`。consoleは、前置きの返事（考えた時間つき）→`shell.searched`の行→返事の順に出し、調べ終えてから返事を考える間だけスピナーを出す。状態行の文言はモックの辞書どおり`status.searching`（「調べ中」。考え中と同じ印）。辞書へ移したのは`status.searching`・`shell.searched`・`console.history_reset`・`face.search_line`。モックにない2点を足した：手動のリセットの区切りの行の文言`console.history_reset_manual`（「（スタッフがリセットしたため）」）と、区切りの行の秒数のための`ConsoleSettings.idleResetMs`（welcomeで送る。backendの`session.idleResetMs`）。会話ログから戻した検索の行は、前置きの考えた時間を持たないため「finished thinking in」の行を省く
- [x] T8-6 【エージェント】比較スクリプト（`scripts/bench_dialogue.ts`）を広げる：Qwen3-8B・Qwen3.5-9B・Qwen3.5-4Bの枠、`search`を出すべき質問・出すべきでない質問の判定、複数ターンの台本（質問で終わった割合、同じ型の質問が続いた回数）、自己認識を問う質問の一覧。開発機にないモデルは飛ばせるようにする
  - 推奨: Sonnet・high以上
  - 依存: T8-2
  - 実施: Opus・high
  - メモ: 集計は`scripts/lib/dialogue_bench.ts`。`config/bench.default.json`に、Qwen3-8B・Qwen3.5-9B・Qwen3.5-4B・Qwen3-4Bの枠（どれも8080）、`questions`・`search.should`・`search.shouldNot`・`self`・`scripts`・`questionTypes`（質問の型。最後の文に合う正規表現の上から順。どれにも合わなければ「その他」）。llama-serverの`/v1/models`のidに`match`（なければ`model`）が含まれない接続先は飛ばす（1つのllama-serverでモデルを入れ替えて`--target`で流す。`/health`に応答しない接続先も飛ぶ。`--no-model-check`で確かめない）。台本は設定の往復数で履歴を渡し、質問のループの判定はバックエンドと同じ。台本で検索語が出たときの2回目は`--search none|stub|tavily`（既定none＝検索の失敗）。`--only`で区分を絞れる。偽のllama-serverで流し、要約と台本の表、別のモデルの読み込み中の飛ばしを確かめた。CONTRIBUTINGの比較スクリプトの節は、T8-14で書き直す
- [x] T8-7 【ユーザー】Tavilyに登録してAPIキーを`config/backend.local.json`に書き、無料枠（月1,000クレジット）を超えたときに止まるか課金されるかを確かめる
  - 依存: T8-1
  - メモ: 無料枠を超えると止まり、課金はされない（ユーザーが確かめた）。T8-1の`quota`の扱いのままでよい
- T8-8 → T8-13へ移動
- T8-9 → T8-14へ移動
- T8-10 → T8-12へ移動
- [x] T8-11 【エージェント】（バックエンドPCで）比較スクリプト（`bench_dialogue.ts`）を、`whisper-server`を載せた状態のGPUで、Qwen3-8B・Qwen3.5-9B・Qwen3.5-4B・Qwen3-4Bについて流し、形式の崩れ・`search`の判断・質問で終わった割合・自己認識・応答時間・専用GPUメモリを報告する。文脈の長さ（`-c`）の候補はW7-6で収まった範囲にする（T11-3の一部）
  - 推奨: Sonnet・medium以上
  - 依存: T8-6, T8-7
  - 実施: Sonnet・medium
  - メモ: `whisper-server`（large-v3-turbo q5_0・VAD）を載せ、llama-server b8884（Vulkan）を`-c 4096 --reasoning off -ngl all`で、4モデルを入れ替えて`--target`で流した（結果は`logs/bench/261121074358.md`〜`…074747.md`、専用GPUメモリは`logs/bench/t8-11_gpu.txt`。どちらもGit管理外）。形式の崩れと失敗は4つとも0。`persona_self.md`が空で`persona.md`の「インターネットにつながっていない」が残ったままの状態の値（T8-13で直すと変わる）
    - 検索すべき→した／すべきでない→しなかった／台本の質問で終わった割合／同じ型の連続／考えた時間の中央値：Qwen3-8B 2/6・6/6・36%・0・813ms、Qwen3.5-9B 2/6・6/6・29%・1・2467ms、Qwen3.5-4B 1/6・6/6・36%・0・1664ms、Qwen3-4B 5/6・6/6・36%・2・543ms
    - 専用GPUメモリ（whisperのみ約1,297MiB。読み込み後→会話中の最大）：Qwen3-8B 6,674→6,736MiB、Qwen3.5-9B 6,678→6,764MiB、Qwen3.5-4B 4,397→4,460MiB、Qwen3-4B 4,556→4,623MiB。8GBに、どれも`-c 4096`で収まる（8B・9Bの余りは約1.2GB）
    - 自己認識：どのモデルも、`persona_self.md`がないため事実を作る（Qwen3-8Bは「車輪で動きます」「電動の車が好き」など）。T8-13の素材
    - 2回目（`persona.md`を直したあと。`persona_self.md`は見出しだけのまま。結果は`logs/bench/261121075827.md`〜`…080211.md`。1回目のログは`logs/bench/t8-11_run1/`）：検索すべき→した／すべきでない→しなかった／質問で終わった割合／同じ型の連続／形式の崩れ／中央値ms／専用GPUメモリ（読み込み後→最大）は、Qwen3-8B 5/6・6/6・29%・0・0・802ms・6,667→6,745MiB、Qwen3.5-9B 5/6・6/6・21%・0・0・2,509ms・6,672→6,745MiB、Qwen3.5-4B 4/6・6/6・14%・0・1・1,646ms・4,403→4,492MiB、Qwen3-4B 5/6・6/6・7%・0・0・570ms・4,562→4,629MiB。検索の取りこぼしは、Arduino Unoの質問（8B・9B・Qwen3.5-4B）と長岡出身の有名人の質問（Qwen3.5-4B・Qwen3-4B）。Qwen3.5-4Bは「今日はどこから来たの？」で「ん」を繰り返して崩れた（1回）。直したあと、検索の判断が全モデルで改善し、質問で終わった割合は下がった
    - 所感：応答時間はQwen3-4Bが最短、Qwen3.5は`--reasoning off`でも遅い。検索の判断はQwen3-4Bだけが多く出したが、人格の指示が食い違った状態のため、T8-13のあと同じ条件で流し直して比べるとよい
- [x] T8-12 【ユーザー】T8-11の結果から、正のモデルと文脈の長さを決め、`config/backend.local.json`とllama-serverの起動オプション（CONTRIBUTINGの手順）に書く（エージェントに書かせてもよい）（T11-3の残り）
  - 依存: T8-11
  - 実施: Sonnet・medium（ユーザーの決定を、エージェントが書いた）
  - メモ: 正はQwen3-8B（`qwen3-8b`）、副はQwen3-4B（`qwen3-4b`）、文脈の長さは`-c 4096`のまま。`config/backend.default.json`はすでにこの値（`llm.models.main`・`sub`、`activeAlias`は`main`）で、変更なし。`scripts/register_backend_tasks.ps1`の既定のモデルを`Qwen3-8B-Q4_K_M.gguf`・`qwen3-8b`に直し、CONTRIBUTINGの「llama-server（llama.cpp）」（Gemma 4 E2Bを外し、正・副の2つにした）・モデルを決めた経緯・Qwen3.5の扱いを書き直した
- [x] T8-13 【ユーザー】`config/persona_self.md`に自己認識の事実を、`config/persona.md`に質問の頻度の方針と検索の判断の指示を書く。バックエンドPCの正のモデルで比較スクリプトの台本を流しながら直す（流すのはエージェントに任せてもよい）
  - 依存: T8-12
  - 実施: Sonnet・medium（ユーザーの指示で、エージェントが書き、流した）
  - メモ: `persona.md`に「調べるかどうかの判断」「質問の頻度」を足し、`persona_self.md`のカメラ・履帯の記述を「履帯は今日は動かない・カメラは登録にだけ使う」に直した。`search_results.md`に、聞き返さず分かったことを伝える指示を足した。Qwen3-8B・`--search tavily`で、検索すべき→した6/6、すべきでない→しなかった6/6、台本の質問で終わった割合14%、同じ型の連続0回、形式の崩れ0（`logs/bench/261121082531.md`。1回目の流し方は`261121081554.md`・`261121082042.md`）。残り：台本の雑談（「赤いLEDが好き」「ラーメンが好き」など）でまだ検索する。検索した回の考えた時間は7〜14秒で、検索の待ちと2回目のLLMのどちらが長いかはW8で確かめる。「車輪で走るの？」には「履帯で動きます」と答える
- [x] T8-14 【エージェント】`CONTRIBUTING.md`に、検索の設定（APIキー、件数、回数の確かめ方）、人格プロンプトの2つのファイル、比較スクリプトの使い方を書く
  - 推奨: Sonnet・medium以上
  - 依存: T8-5, T8-6
  - 実施: Sonnet・medium
  - メモ: `CONTRIBUTING.md`に「検索と人格プロンプト」の節を足した（Tavilyの登録とAPIキー、`maxResults`・`timeoutMs`、無料枠を超えると止まり課金されないこと、今月の回数の確かめ方（`admin status`・`data/usage.json`）、スタブの使い方、`persona_self.md`と`persona.md`の分担と食い違いの注意、`dialogue/`の指示の文面）。「モデルの比較」を、区分・検索の判断・台本・`--search`・接続先の飛ばし方まで書き直した。設定ファイルの表に`search`・`dialogue`・`session`の行を、管理用CLIに`reset`・`model`を足し、人格プロンプトの読み込みの説明を2つのファイルに直した

## Phase 9: 走らせる（v8で廃止）
- T9-1 → 廃止（v8で走行をスコープ外にしたため。以下同じ）
- T9-2 → 廃止
- T9-3 → 廃止
- T9-4 → 廃止
- T9-5 → 廃止
- T9-6 → 廃止

## Phase 10: ランチャー
Phaseの推奨: Opus・high以上
引き継ぎ: T10-1〜T10-13とW10-1〜W10-3は完了。W10-8〜W10-12は、v9でランチャー・トンネル・バックエンドPCをなくしたため廃止（OSCの展示で実地に動いたことを検証の代わりとした。`development/261208172543_change_cloudflare.md`）。次はPhase 12のT12-1
- [x] T10-1 【エージェント】`apps/launcher`の土台を作る：Tauri 2.12以降＋素のTypeScript＋Vite、識別子`com.nid-techtech.tekurobokun-launcher`、`tokens.css`、i18n（S03の`launcher.*`の文言を辞書へ移す）、マスターSVGからのアイコン（生成スクリプトを広げる）、ワークスペースとcheckコマンドへの組み込み
  - 依存: T6-7
  - 実施: Opus・high
  - メモ: Phase 8の完了前に先回りした（ユーザーの指示。T10-1〜W10-12はPhase 8に依存しない）。開発サーバーは1430（機体アプリの1420と分けた）。アイコンは`scripts/gen_tauri_icons.ts`（`robot:icons`・`launcher:icons`。旧`gen_robot_icons.ts`）。辞書はモックから言い回しとキーを変えた：入力元は`launcher.src_console`（`console:{name}`。名前は登録済みの端末から）、稼働時間は`uptime_hm`・`uptime_ms`、`ev_paired`は`{name}`、`ev_heartbeat_fail`は`{n}/{max}`、`ev_reset`は秒なし（管理用APIに無音の秒数がないため）。失敗の理由・できごとのキーを足した（W10-2で確かめる）
- [x] T10-2 【エージェント】`ServiceSupervisor`（Rust）を作る：6つのサービス（`stt`を含む）の起動・停止・再起動、Job Objectでのまとめ、起動前のポートの確認、出力のファイル保存（`logs/launcher/`）、状態と稼働時間、依存の順の［すべて起動］（`stt`は`llm.main`の読み込みが終わってから、VOICEVOXはLLMを待たない）と、失敗時に後ろを起動待ちで止める処理。設定の雛形`config/launcher.default.json`
  - 依存: T10-1
  - 実施: Opus・high
  - メモ: `src-tauri/src/`の`supervisor.rs`・`job.rs`（サービスごとのJob Object。停止はジョブごと終了）・`http.rs`（手元のHTTP。WebViewのCORSを避けるため、起動の確認・ハートビート・管理用APIはRustから呼ぶ）・`config.rs`。起動は「読み込み中」→`readyUrl`が200番台で「稼働中」、`startTimeoutMs`で失敗。依存は`after`（記載順で前のものだけ）。失敗したものを手で起動して稼働中になれば、起動待ちの続きを起動する。`{home}`・`{repo}`を置き換える。`launcher.json`がなければ雛形を書き出す。Rustのテストは`cargo test`（12件）
- [x] T10-3 【エージェント】`AdminClient`を作る：管理用APIの呼び出しと、`/admin/events`の購読（切れたら再接続）
  - 依存: T10-1, T8-4
  - 実施: Opus・high
  - メモ: `apps/launcher/src/admin_client.ts`。HTTPはRustの`admin_request`（`/admin/`で始まるパスだけ）を通す。購読はstatusを受けた時点でつながったとみなし、切れたら1秒から5秒まで間隔を広げて再接続する
- [x] T10-4 【エージェント】`HealthWatcher`を作る：正のLLMのハートビートと`llm_timeout`を失敗として数え、続けて3回で、正の終了→ポートとプロセスの解放を待つ→一定時間待つ→副を同じポートで起動→`PUT /admin/llm-model`で`sub`を伝える。`stt`は止めない。正に戻すのは手動
  - 依存: T10-2, T10-3
  - 実施: Opus・high
  - メモ: `apps/launcher/src/health_watcher.ts`。切り替えの手順（終了→ポートの解放を`failover.releaseTimeoutMs`まで待つ→`failover.settleMs`待つ→副を起動）はRustの`switch_service`。数えるのは、別名がmainで、正が稼働中か稼働後に落ちたときだけ。［副に切り替え］（手動）は正を「停止」にし、警告の帯を出さない。backendの別名が食い違ったら（backendの再起動）伝え直す
- [x] T10-5 【エージェント】ランチャーの画面を作る：サービスの行、入力元のラジオ、マイクの一時停止と再開、会話のリセット、外部サービスの行（今月の検索回数だけ）、端末の行と登録の解除、登録コードの面（`zxing-wasm/writer`のQR・文字・残り時間・新しいコード・拡大表示）、できごとの一覧、警告の帯
  - 依存: T10-4
  - 画面: S03a, S03b, S03c, S03d, S03e
  - 実施: Opus・high
  - メモ: `apps/launcher/src/`の`main.ts`（つなぐ）・`view.ts`（描く）・`format.ts`（行のボタン・数・時刻。テストあり）・`qr.ts`。入力元の選択肢は、機体のマイクと登録済みのconsole（管理用APIに設定のconsoleの一覧がないため）。登録コードは、つながったとき・期限が切れたとき・登録されたときに自動で出し直す。状態行の「n/m」は待機（副）を正常として数える。モックにないもの：設定を読めないときの帯、登録の解除の確認、できごとの行（停止・失敗・解除・入力元・マイク・リセット・切り替えの失敗）。`apps/launcher/preview.html`で、Tauriなしで各状態を描ける（W10-2で使う）
- [x] T10-6 【エージェント】サインイン時の自動起動（公式のautostartプラグイン）と「起動したら全部立ち上げる」の設定を加える。タスクスケジューラのスクリプト（`scripts/register_backend_tasks.ps1`・`unregister_backend_tasks.ps1`）と、`CONTRIBUTING.md`のその記述を消す
  - 依存: T10-5
  - 実施: Opus・high
  - メモ: 自動起動はRust側で、`launcher.json`の`autostart`に合わせて、起動のたびにautostartプラグインの登録を有効・無効にする（画面に切り替えを置かない。モックにないため）。`startAllOnLaunch`は起動時にRustが［すべて起動］を行い、画面はその行をできごとに出す
- [x] T10-7 【エージェント】`CONTRIBUTING.md`に、ランチャーの開発・ビルド・設定（`launcher.json`の場所と項目、6つのサービスと起動の順）と、本番の手順を書く：名前付きトンネル、TavilyのAPIキーの置き場所、正副のモデルとllama-server・`whisper-server`の起動オプション、ランチャーのビルドとインストールと自動起動、Windowsの設定（自動サインイン、スリープ、Windows Update、ポート8787の受信の許可をやめる、`host`を`127.0.0.1`に戻す）、PWAの入れ直し、Chrome Remote Desktop（PINと2段階認証）（T11-1の残りを統合）
  - 推奨: Sonnet・medium以上
  - 依存: T10-6
  - 実施: Opus・high
  - メモ: CONTRIBUTINGの「ランチャー（apps/launcher）」（開発・設定・起動の順・切り替え・画面）、「本番の形にする（名前付きトンネルとランチャー）」（T11-1の残りを統合）、「自動起動」「展示当日の運用」を書き直し、ビルド・アイコン・リリース・構成にランチャーを足した。端末の登録し直しは、LANがつながっている間に機体の登録を解除してトンネルのURLのQRを読ませる順にした。cloudflaredの`--metrics`（`run`の前）と`/ready`（接続があるときだけ200）は公式ドキュメントで確かめた
- [x] T10-8 【ユーザー】公開ホスト名を決め（サークルの他の用途と衝突しないか）、cloudflaredの名前付きトンネルを作る（T11-4から移動）
  - 依存: T10-7
- T10-9 → T10-12へ移動
- T10-10 → T10-13へ移動
- [x] T10-11 【エージェント】（バックエンドPCで）ランチャーをビルドし、`launcher.json`に6つのサービス（正副のモデルとllama-serverの起動オプション、`whisper-server`（`--vad -vm`を含む）、VOICEVOX、backend、cloudflared）を書く。`config/backend.local.json`の`publicUrl`を公開ホスト名にする（`host`は、機体を登録し直すまで`0.0.0.0`のまま。戻すのはT10-12）。手順の食い違いはCONTRIBUTINGを直す（T11-5の一部）
  - 推奨: Sonnet・high以上
  - 依存: T10-8
  - 実施: Sonnet・high
  - メモ: リリースビルドは成功（`apps/launcher/src-tauri/target/release/bundle/nsis/tekurobokun-launcher_0.1.0_x64-setup.exe`）。`launcher.json`は`%APPDATA%\com.nid-techtech.tekurobokun-launcher\`に雛形から置き、違いは`tunnel`の`detail`（`tekuroboapi.nid-techtech.com`）だけ（雛形が指す実行ファイル・モデルはすべて`~	ekurobo_servers`に実在を確認）。**`tunnel`の`args`の最後の`""`（トークン）は空のまま。ユーザーが貼る**（T10-12の前）。`backend.local.json`の`publicUrl`は`https://tekuroboapi.nid-techtech.com`にし、`host`は`0.0.0.0`のまま（T10-12で戻す。計画の整備として直した。`development/261121083615_fix_phase10.md`）。インストーラーの実行・ランチャーの起動・サービスの起動は未実施（W10-8・T10-12）。CONTRIBUTINGに直す食い違いはなかった
- [x] T10-12 【ユーザー】バックエンドPCを本番の形にする：自動サインイン、ランチャーのインストールと自動起動と「全部立ち上げる」、Chrome Remote Desktop、スリープの無効、機体の登録し直し（LANでつながっている間に登録を解除し、トンネルのURLのQRを読ませる）のあとで、`config/backend.local.json`の`host`の行を消して（`127.0.0.1`に戻る）backendを再起動し、v5で足したポート8787の受信の許可を消す（CONTRIBUTINGの「本番の形にする」の手順6・7）（T11-5から移動）
  - 依存: T10-11
- [x] T10-13 【ユーザー】タブレット・スマホで、公開ホスト名のconsoleをPWAとして入れ直す（T11-6の一部）
  - 依存: T10-12

## Phase 11: 会場と同じ条件での通し（v9で廃止）
- T11-1 → T7-18・T10-7に統合（v7で実機の検証を各Phaseへ移したため。以下同じ）
- T11-2 → T7-19・T7-20に分割
- T11-3 → T8-11・T8-12に分割
- T11-4 → T10-8へ移動
- T11-5 → T10-11・T10-12に分割
- T11-6 → T7-21・T9-6・T10-13に分割（T9-6はv8で廃止）
- T11-7 → T7-25・W9-5に分割（走行の速さはW9-5で決める。W9-5はv8で廃止）
- T11-8 → 廃止（v9でランチャー・トンネル・バックエンドPCをなくしたため。会場と同じ条件での通しはT18-4・W18-2で行う）

## Phase 12: 公開の準備（OSC版 2.0.0）
Phaseの推奨: Sonnet・high以上
引き継ぎ: Phase 12は完了（2.0.0のタグ`v2.0.0`（53ef02a）、`v1.0.0`（069b940）、CIの成功を確認済み）。次はPhase 13のT13-1（Opus・high以上。`/clear`してから）
- [x] T12-1 【ユーザー】掲示とREADMEの注意事項の文言（声は外に送らず、検索語だけをTavilyに送ること）を決める
  - 依存: T10-13
  - メモ: v9で依存を、廃止したW11-7からT10-13に替えた
  - メモ: OSCの展示パネル（`tctc_panel2_tekurobo_ai_261121071813.pdf`）の文言で決定：「来場者との会話のログデータは3ヶ月以下の保存期間を経て消去されます。その間にこのデータはテクロボくんLLMの学習に利用されます。個人を特定できるような内容は人の手で弾きますが、これに関連するトラブルが発生した場合、TECH☆TECHおよびテクロボくん開発チームは何ら責任を負いません。来場者の声は、実機とサーバーの間の閉じた通信内で扱います。Webで調べるときは、検索する言葉だけを外部の検索サービス（Tavily）に送信します。テクロボくんと会話をする場合、このデータ保護規約と免責事項に同意するものとみなします。」「※テクロボくんはAIであり、間違ったこと、ポンコツなこと、失礼なことを言うことがあります。」。READMEはT12-2でこれを元に書く
- [x] T12-2 【エージェント】READMEとGitHubのAbout欄の文案を書き直す（会場と自宅の構成、外部に送るもの、会話の記録、コード署名がないこと）。`CONTRIBUTING.md`の古い記述を直す
  - 依存: T12-1
  - 実施: Sonnet・high
  - メモ: READMEはv8の構成（会場の機体・自宅のバックエンドPC・Cloudflareの名前付きトンネル・Tavily）で書き直した。声は自宅のPCの中だけで処理し、Cloudflareは中継のみ、外部に送るのは検索語（Tavily）だけと書いた。T12-1の文言（3か月以下の保存・学習への利用・免責・AIの注意）は注意事項に取り込んだ。スクリーンショットは撮っていない（`docs/images/`はない）。CONTRIBUTING.mdは、本番とLANの書き分け、PWAのflagsの手順の位置づけ、会話ログの掲示の書き方、リリースの版番号（`v{バージョン}`）を直した。バージョンの振り直しはT12-3。About欄の文案（設定はユーザー）：説明文「Talking mascot robot for the TECH☆TECH exhibition booth. It listens through its own microphone, replies with voice, facial expressions and subtitles, and searches the web when it needs facts.」、トピック `robot` `mascot` `tauri` `typescript` `bun` `whisper-cpp` `llama-cpp` `voicevox` `cloudflare-tunnel`、Websiteは空
- [x] T12-3 【エージェント】2.0.0のリリース準備をする（`CHANGELOG.md`、バージョン（ランチャーを含む）、`timeline.md`、機体アプリとランチャーの`tauri build`の確認）。あわせて、バージョンを振り直す（SPEC v9の7節）：`CHANGELOG.md`の`0.1.0`を`1.0.0`（メイカーズ版）に書き換え、`timeline.md`に訂正の行を追記し（過去の行は書き換えない）、タグを打つコミットの候補（`nid-techtech/tekurobokun-lite`の`v0.1.0`、このリポジトリの`v1.0.0`・`v2.0.0`）を出す。コミットメッセージとコマンドの提示で停止する（タグはユーザーが打つ）
  - 依存: T12-2
  - メモ: v9で0.2.0を2.0.0にし、振り直しを足した
  - 実施: Sonnet・high
  - メモ: バージョンを2.0.0にそろえた（`package.json`7件・`tauri.conf.json`2件・`Cargo.toml`2件・`Cargo.lock`2件・`bun.lock`）。`CHANGELOG.md`は`0.1.0`を`1.0.0`に書き換え、2.0.0の節を足した。`timeline.md`に訂正の行とリリース準備の行を追記した（2.0.0は「プランアセット v8の構成」と書いた。v9は取り込み済みだが未着手のため）。確認：`bun run check`通過、機体アプリとランチャーの`tauri build`成功（2.0.0のインストーラーができた）、アイコンは最新のマスターSVGと一致（icnsは生成のたびにバイト列が変わるだけなので、元に戻した）。タグを打つコミットは、ユーザーが決める。README末尾の互換表（SPEC v9の7節）はv9のPhase 13（`PROTOCOL_VERSION`）で足す

## Phase 13: Workersへの土台（スタブで全体が動く）
Phaseの推奨: Opus・high以上
引き継ぎ: T13-1〜T13-7は完了（`bun run check`通過）。次はwalkのW13-1（Phase 13の検証）。LANから試すときは`bun run backend:dev --ip 0.0.0.0 --var publicUrl:http://{LANのIP}:8787`（手順は`CONTRIBUTING.md`の「バックエンドと入力ページ」）。比較スクリプトの設定は`config/bench.*.json`の`services`。ランチャーのbackendの起動は動かない（Phase 17で消す）。`health.tts`は文字列なので、真偽で判定しない（`=== "down"`）。imple 3節の「タイマーはalarmにまとめる」と、実装（会話のタイマーはsetTimeout、alarmはログの削除だけ）が食い違っている（T13-3のメモ。impleを直すかは未決）
- [x] T13-1 【エージェント】`packages/protocol`をv9の形にする（imple 4節）：整数の`PROTOCOL_VERSION`（`1`）を置き、`hello`で送る。食い違えば`protocol_mismatch`を返して切断する。返事に`gesture`、ログの行に聞き流しの印と出典を足す。`Health`を`stt`・`llm`・`tts`・`search`と機体の接続にし、ttsの状態（稼働中・起動中・休止）を足す。管理用APIの型をv9の一覧にする（正副のLLMとランチャーのハートビートの型は消す）。検証関数と単体テストも直す
  - 依存: T12-3
  - メモ: 2.0.0のタグを打ってから着手する
  - 実施: Opus・high
  - メモ: protocolに`PROTOCOL_VERSION`・`protocolMismatch`・`parseGestureRequest`・`parseLogsRange`を足した。`protocol`のないhello（v8まで）は0として読み、食い違いにする。出典のURLはhttp・httpsだけ通す。管理用APIのパスは`/admin/api/*`（`/admin/events`はそのまま）。利用側が壊れるため、ユーザーの判断で、利用側をv8の振る舞いのまま型だけ合わせた：Bunのbackendは`gesture: "none"`・`gestureEnabled: true`・`search: true`・ttsは`running`か`down`、出典はTavilyの結果から、`usage`のトークン数と`logCount`は0、LLMの時間切れは`service_down`（`llm timeout …`）、helloの版の食い違いで切断（close 4002）。正副の切り替えのAPIとCLIの`model`をなくし、`LlmAlias`はbackend（`llm_alias.ts`）とランチャーの中に移した（ランチャーの副への切り替えはbackendに伝わらない）。機体とconsoleはhelloで版を送るだけ（`protocol_mismatch`の画面はT13-5）。`CONTRIBUTING.md`から`admin model`の行を消した
- [x] T13-2 【エージェント】backendの中身から実行環境を切り出す：`ConversationSession`・`InputSourceRegistry`・`DeviceAuth`・`ContentFilter`・`ConversationLog`が使う時刻・保存（端末・検索回数・会話ログ）・乱数・`fetch`をインターフェースにして注入する形にし、テストはメモリの実装で動かす。振る舞いは変えず、既存の単体テストが通るようにする
  - 推奨: Opus・xhigh以上
  - 依存: T13-1
  - 実施: Opus・xhigh
  - メモ: 5つのクラスと`time.ts`・`anti_loop.ts`を`apps/backend/src/core/`に移した。`core/runtime.ts`に`Clock`・`Random`・`Timers`・`Fetch`と、同期の保存`DeviceStore`・`UsageStore`・`LogStore`（imple 4節の形。DOのSQLiteに合わせて同期）、Web標準の実装（`systemClock`・`cryptoRandom`・`systemTimers`）を置き、`core/memory.ts`にメモリの実装、Bunのファイルの実装（v8のファイルの形）は`src/file_store.ts`（T13-6でなくす）。coreは`tsconfig.core.json`（Bunの型なし、libはES2022とDOM）でも型検査し、backendの`typecheck`に含めた。保存が同期になったため、`DeviceAuth.pair`・`revoke`、`ConversationLog.append`・`loadRecent`、`SearchUsage.increment`は同期にした（`DeviceAuth.load`と`SearchUsage.load`はなくした）。トークンのSHA-256とbase64はcoreの自前の実装（helloで同期に照合するため。node:crypto・Bufferと同じ値をテストで確かめた）。`LogStore.export`の範囲はJSTの日付で両端を含み、`at`の昇順。`data/usage.json`にトークン数の項目を足した（v8のファイルは0として読む）。`loadFilterConfig`は`config.ts`へ、プロンプトの文面の読み込み（`Bun.file`）は`dialogue/prompt_files.ts`へ分けた。llama・Tavily・`httpProbe`にも`fetch`を渡せるようにした。保存の実装の同じ振る舞いは`src/stores.test.ts`で確かめる（SQLiteの実装もここに足せる）
- [x] T13-3 【エージェント】Workerの入口と`RobotHub`（Durable Object）を作る：`wrangler.jsonc`（名前`tekurobokun`、`vars`、SQLiteのmigrations、consoleの静的配信）、WSSの受け口（WebSocket Hibernation API。接続ごとの端末の情報は接続に添付して持つ）、SQLiteの保存の実装（端末・検索回数・会話ログ）、3か月より古いログの削除（alarm）、音声認識・LLM・声のスタブ。APIキーなしで`wrangler dev`で動くようにする。Wranglerは着手時の最新を使い、APIは公式ドキュメントで確かめる
  - 依存: T13-2
  - 実施: Opus・high
  - メモ: Wrangler 4.171.1（`apps/backend`のdevDependencies）、`compatibility_date`は2026-12-01。`src/worker/`に、入口（`index.ts`。`/ws`は`getByName("robot-hub")`の`RobotHub`へ、それ以外は`ASSETS`。`run_worker_first: ["/ws"]`）、`robot_hub.ts`（DO。`acceptWebSocket`、alarmで1日1回`retention.days`（90）より古いログを削除）、中身の`hub.ts`（v8の`Server`の役割。DOのAPIには`HubSocket`・`SqlExec`の形だけで依存し、bun testで動かす）、`sql_store.ts`（`devices`・`usage`・`logs`・`state`の表）、`vars.ts`、`hub_health.ts`を置いた。公式ドキュメントで確かめた点：予定された`setTimeout`がある間はDOは休止しない（会話のタイマーはsetTimeoutのままにし、alarmはログの削除だけに使う。imple 3節の「alarmに1つにまとめる」から変えた）、休止から戻るとconstructorが走り直す、添付は16KBまで、`sql.exec`でBEGINは使えない。休止から戻るため、入力元・マイク・履歴（`ConversationSession.snapshot`）・登録コードと失敗の記録（`DeviceAuth.pairingState`）を`state`表に書いて戻す。`health`は定期的な問い合わせをやめ（休止できなくなるため）、失敗で落として`healthRetryMs`後に戻す仮の形（Phase 14の`ServiceHealth`で置き換え）。禁止語は`filter.default.json`だけを同梱（`filter.local.json`はimple 6節の生成スクリプトで合わせる）。型は`wrangler types`で`worker-configuration.d.ts`を作る（Git管理外。backendの`typecheck`の最初に作る）。`wrangler dev`で確かめた：静的配信、版の食い違いで切断（4002）、`CF-Connecting-IP`での失敗の制限（ローカルでもヘッダーが通る）、DOのSQLiteに入れた端末のトークンでの機体の`voice`→返事→文の声→`playback_done`→待機中と、会話ログ・`state`の書き込み。登録コードの発行はT13-4の管理用API（`Hub.issuePairingCode`は用意した）
- [x] T13-4 【エージェント】管理用APIを作る：Accessで守るパス（imple 4節）、WorkerでのAccessのJWTの確認（チームのドメインと`aud`は`vars`、`wrangler dev`のときだけ確認を外せる）、HTTPの各操作、`/admin/events`（WebSocket）、会話ログのJSON Linesの書き出し、ttsを起こす・身振りの停止の受け口（状態を持ち、配信する）。開発用のCLI（`scripts/admin.ts`）を新しい管理用APIに合わせ、`OperatorConsole`をなくす
  - 依存: T13-3
  - 実施: Opus・high
  - メモ: 入口（`worker/index.ts`）で、`/admin/api/*`・`/admin/events`について、Originが別のホストの要求を断り（Accessの確認を外した開発機でも、別のサイトから呼ばせないため）、AccessのJWTを確かめてから`RobotHub`へ渡す（`run_worker_first`に足した）。公式ドキュメントで確かめた点：ヘッダーは`Cf-Access-Jwt-Assertion`、公開鍵は`{teamDomain}/cdn-cgi/access/certs`、RS256、`iss`はチームのドメイン、`aud`は配列でAUDタグを含む。ドキュメントのWorkerの例と同じ`jose` 6.3.0（`createRemoteJWKSet`・`jwtVerify`）で確かめる（`worker/access.ts`）。`vars.access`の初期値は`enabled: true`・`teamDomain`と`aud`は空（空のまま有効なら500ですべて断る。Phase 18で入れる）。`wrangler dev`は`bun run backend:dev`が`--var 'access:{"enabled":false}'`で確認を外す（`--var`の値は文字列で届くため、`vars`のオブジェクトの項目はJSONの文字列も読む）。HTTPは`worker/admin_api.ts`、`/admin/events`はDOがタグ`admin`で受け（機体・consoleはタグ`device`）、状態とできごと（`paired`・`unpaired`・`reset`・`input_source`・`mic`・`gesture`・`robot_connected`・`robot_disconnected`・`tts_starting`・`tts_running`・`service_down`・`service_up`）を流す。身振りの停止は`state`表に保存し、`status.gestureEnabled`に出す（`SessionOptions.gestureEnabled`を足した）。声を起こす：稼働中・起動中なら何もせず、落ちていれば起動中→稼働中（スタブは1.5秒）、失敗なら`down`。会話ログの書き出しは`application/jsonl`の添付ファイル。CLIは接続先を`TEKUROBO_ADMIN_URL`（既定`http://127.0.0.1:8787`）、Accessのサービストークンを`TEKUROBO_ACCESS_CLIENT_ID`・`_SECRET`で渡し、`gesture`・`wake`・`logs`を足した（Bunのbackendの管理用API（8788）には向かなくなった）。`OperatorConsole`を消し、Bunのbackendのスタブの停止の切り替えはなくなった（T13-6でBunの起動ごと消す）。`wrangler dev`で確かめた：CLIの全コマンド、`/admin/events`の流れ、無効化での切断（4001）、別のサイトからの要求の403、確認を有効にしたときのJWTなし401・不正なJWT 403。`CONTRIBUTING.md`の管理用APIとCLIの節はT13-7で書き直す
- [x] T13-5 【エージェント】機体の`RobotLink`とconsoleの`Link`をv9のprotocolにする：接続先をWorkersのURL（WSS。開発機は`wrangler dev`のLANのアドレス）にし、`hello`で`PROTOCOL_VERSION`を送り、`protocol_mismatch`で機体はS02e、consoleはS01fにする。`health`の形の変更に合わせる。consoleのビルドの出力をWorkersの静的配信に載せる
  - 依存: T13-4
  - 画面: S01f, S02e
  - 実施: Opus・high
  - メモ: helloの版の送信と`health`の新しい形への対応はT13-1で済んでいた（`judging`は待機、`tts`は`down`だけ眠る。facialのテストあり）。機体の`RobotLink`とconsoleの`Link`は、`protocol_mismatch`を受けたら再接続をやめ（`protocolMismatch`で期待された版を返す）、機体は切断と同じS02e、consoleはS01fのままにする。機体は別の接続先のQRを読んだときだけつなぎ直す。機体のデバッグ表示に`protocol`を足した。consoleの`Link`に接続とタイマーの差し替えを足し、単体テスト（`link.test.ts`）を作った。接続先は、consoleは配信元と同じホストの`/ws`（httpsならwss）、機体はQRの`publicUrl`から（`wsUrlFor`。httpsならwss）で、どちらもv8のままでよかった。`wrangler.jsonc`の`build`で、`wrangler dev`・`deploy`の前にconsoleをビルドし、`wrangler dev`の間は`apps/console/src`の変更でビルドし直す（assetsは`../console/dist`）。機体アプリのCSPは`null`でWSSを妨げない。確かめた：`bun run backend:dev --ip 0.0.0.0 --var publicUrl:http://{LANのIP}:8790`で、consoleのビルドと配信、QRの公開URL、`RobotLink`でのQRの値からの登録→`welcome`・`status`（LANのアドレス）。実機での確かめはW13-3
- [x] T13-6 【エージェント】Bunの`Server`・起動の入口・`--stub`の起動・`data/`と`logs/`へのファイルの保存をなくし、`config/backend.*.json`の項目を`wrangler.jsonc`の`vars`へ移す（imple 6節）。v8の外部サービスの実装（llama-server・`whisper-server`・Tavily）と比較スクリプトは、Phase 14で置き換えるまで、checkコマンドが通る形で残す
  - 依存: T13-5
  - 実施: Opus・high
  - メモ: Bunの`index.ts`（起動の入口と`--stub`）・`server.ts`・`health.ts`・`stub_availability.ts`・Bunの`admin_api.ts`・`file_store.ts`とそのテストを消し、`package.json`の`backend`・`backend:stub`（backendの`start`・`stub`）を消した（backendの`main`は`src/worker/index.ts`）。`config/backend.default.json`を消した。backendの項目はT13-3で`vars`に移し済みで、`host`・`port`・`admin.port`・`healthIntervalMs`・`stt.provider`・`search.provider`は不要になった。比較スクリプトが使うv8の外部サービスの設定（`llm`・`stt.whisper`・`stt.bench`・`search`・`dialogue.questionLoopThreshold`）は`config/bench.default.json`の`services`へ移し（マシンごとの値は`bench.local.json`の`services`。Phase 14で消す）、`config.ts`は`loadBenchServices`と型・人格の読み込みだけにした（`loadFilterConfig`は使い手がなくなり消した）。比較スクリプトのTavilyの回数は、1回の実行の中だけで数える（`MemoryUsageStore`）。`config/backend.local.json`（Git管理外。開発機は`tts.speaker`だけ）は手元に残る。話者74はPhase 14で`vars.tts.speaker`に入れる。ランチャー（Phase 17で消す）の`config/launcher.default.json`のbackendの起動はもう動かない。確認：`bun run check`通過、`wrangler deploy --dry-run`でWorkerのバンドルが通る
- [x] T13-7 【エージェント】`CONTRIBUTING.md`の開発の手順を`wrangler dev`にする（スタブでの起動、LANから機体とconsoleをつなぐ方法、管理用のCLI、Accessの確認を外す設定）
  - 推奨: Sonnet・medium以上
  - 依存: T13-6
  - 実施: Sonnet・high
  - メモ: `CONTRIBUTING.md`の「起動」の節を`wrangler dev`の手順に書き直した（「バックエンドと入力ページ」「端末の登録」「タブレットへのインストール」「設定」（旧「設定ファイル」）「禁止語と会話ログ」「検索と人格プロンプト」と、開発環境・機体アプリの節・リポジトリ構成の記述）。内容：`bun run backend:dev`（入力ページのビルドは`wrangler.jsonc`の`build`が自動で走らせる）、スタブの会話の確かめ方（「崩れ」「落ちて」「きんしご」）、状態は`apps/backend/.wrangler/state/`に残ること、管理用APIの一覧とAccessの確認を外す設定（`backend:dev`の`--var`）、管理CLIの全コマンドと`TEKUROBO_ADMIN_URL`・サービストークン、LANから機体とconsoleをつなぐ方法（`--ip 0.0.0.0 --var publicUrl:…`、`.dev.vars`でも上書きできる）、`PROTOCOL_VERSION`の食い違い（4002）、`vars`の表。確かめた点：`.dev.vars`の`publicUrl`が登録のQRに出ること、`bun run backend:dev --port … --ip …`が`wrangler dev`まで渡ること、`.wrangler/state`に入力元が残ること。`filter.local.json`がWorkerに取り込まれないこと（生成スクリプトはPhase 14）、人格プロンプトとTavilyの使い道（比較スクリプトだけ）も書いた。ランチャー・開発機の仮のサーバー・バックエンドPC（本番）・展示当日の運用の4つは、v8の手順のまま、冒頭にv8の手順であることとなくした項目を書き、Phase 14・17・18で書き直す（T14-10・T17-4・T18-1に含まれる）。確認：`bun run check`通過

## Phase 14: クラウドの外部サービス（音声認識・Claude・声）
Phaseの推奨: Opus・high以上
- [ ] T14-1 【ユーザー】CloudflareのアカウントでWorkers Paidを有効にし、AnthropicのAPIキーを作って開発機の`apps/backend/.dev.vars`（Git管理外）に置く。ローカルでContainersを動かすためにDockerが要る場合は入れる（要るかどうかと入れるものは、エージェントが公式ドキュメントで確かめて伝える）
  - 依存: T13-7
- [ ] T14-2 【エージェント】`SpeechRecognizer`をWorkers AI（`@cf/openai/whisper-large-v3-turbo`、日本語に固定、`vad_filter`）にする。返る値で捨てる判定（`empty`・`low_logprob`・`hallucination`）ができるかを確かめ、できなければ決まり文句の一覧と音声の長さで代える。`whisper-server`の実装・設定・`scripts/setup_whisper.ps1`を消す。`scripts/bench_stt.ts`を、録音のセットをWorkers AIに流して誤り率・時間・捨てた数を出し、実行前に呼ぶ回数と費用の見積もりを出す形にする
  - 依存: T14-1
- [ ] T14-3 【エージェント】`DialogueEngine`をClaude API（公式SDK`@anthropic-ai/sdk`、`claude-haiku-5-5`）にする（imple 3節・4節）：`strict: true`の`respond`ツールで`{reply, say, emotion, gesture}`を受ける、`web_search`（`max_uses: 1`、`user_location`、`allowed_callers: ["direct"]`）を渡す、ストリーミングで検索の開始・検索語・出典・`respond`の引数を取り出す、検索の開始で定型の前置きを話させる、今月の検索回数とトークン数を`usage`から数える、上限で`web_search`を渡さない、検索の失敗は検索なしで答えさせる、人格プロンプトをキャッシュに載せる、effortを設定で渡す。ツールの版とHaiku 5.5でWeb検索が使えるか（Models APIの`capabilities`）は着手時に確かめる。`WebSearcher`（Tavily）・llama-serverの実装・正副の別名をなくす。会話ログにモデルのID・トークン数・出典のURLを足す。スタブは、検索あり・なし・失敗・身振りの返事を、入力の文で選べるようにする
  - 依存: T14-2
- [ ] T14-4 【エージェント】`scripts/bench_dialogue.ts`を、Claude Haiku 5.5とClaude Sonnet 5.5（effortを含む）の比較にする。比べる項目と、v8の質問セット・台本は変えない。実行前に呼ぶ回数と費用の見積もりを出す
  - 推奨: Sonnet・high以上
  - 依存: T14-3
- [ ] T14-5 【エージェント】consoleのS01hに、検索の出典の行（ページ名とドメイン）を足す。文言はモックから辞書へ移す
  - 推奨: Sonnet・high以上
  - 依存: T14-3
  - 画面: S01h
- [ ] T14-6 【エージェント】`TtsEngine`を、ContainersのVOICEVOX ENGINE 0.25.2（CPU版）にする：`apps/backend/containers/voicevox/`のDockerfile、インスタンス（`standard-3`から）、休止までの時間（設定）、機体の接続時と管理用APIの「ttsを起こす」で起こす、起きるまで機体は考え中の顔、ttsの状態（稼働中・起動中・休止）の配信。開発機ではローカルのVOICEVOX ENGINEにも向けられるようにする。動く場所と起動にかかる時間を測って記録する
  - 依存: T14-3
  - 画面: S02d
- [ ] T14-7 【エージェント】`ServiceHealth`を作る：外部サービスを呼んだ結果から`stt`・`llm`・`tts`・`search`の状態を決め、機体（S02e）・console（S01f）・`/admin/events`へ知らせる。応答しなくなったとき・戻ったときを、できごととして出す
  - 依存: T14-2, T14-3, T14-6
  - 画面: S01f, S02e
- [ ] T14-8 【ユーザー】人格プロンプト（`config/persona.md`・`config/persona_self.md`）を、Claude向けに書き直すかを決め、要れば書き直す（SPEC v9の9節）
  - 依存: T14-3
- [ ] T14-9 【エージェント】比較スクリプト（対話・音声認識）の呼ぶ回数と費用の見積もりを示し、ユーザーの承認を受けてから流す。結果から、effort、検索の絞り込み（`allowed_callers`）、捨てる条件のしきい値を提案し、ユーザーが決めた値を`wrangler.jsonc`の`vars`の初期値にする。結果は`logs/bench/`に残す
  - 依存: T14-4, T14-7, T14-8
- [ ] T14-10 【エージェント】`CONTRIBUTING.md`に、APIキーの置き場所（`.dev.vars`）、実際のサービスでの`wrangler dev`、ローカルのVOICEVOXに向ける設定、Containersの開発の手順、比較スクリプトの費用と見積もりを書く
  - 推奨: Sonnet・medium以上
  - 依存: T14-9

## Phase 15: 話しかけられたときだけ返事をする
Phaseの推奨: Opus・high以上
- [ ] T15-1 【エージェント】`AddresseeGate`と判定の流れを作る（imple 3節・5節）：名前の一覧（表記ゆれを含む）と会話中の時間（初期値20秒）で「必ず返事をする」を決め、当たらなければClaudeに`reply`で判定させる。判定の基準の指示は、開発者が直せる設定のファイルに置く。判定の間は機体の顔を待機のままにし、必ず返事をする発言は考え中にする。`reply`が`false`なら待機に戻し、consoleに聞き流しの印つきで配信し、履歴に入れるが無音の時間は延ばさない。consoleからの入力は判定しない。会話ログに判定の結果と当たった規則を残す
  - 依存: T14-10
  - 画面: S02a, S02d
- [ ] T15-2 【エージェント】consoleのS01hに、聞き流した発言の行（薄い色、`(聞き流し)`）を足す。文言はモックから辞書へ移す
  - 推奨: Sonnet・high以上
  - 依存: T15-1
  - 画面: S01h
- [ ] T15-3 【エージェント】`scripts/bench_dialogue.ts`に、来場者どうしの会話・テクロボくんへの呼びかけ・会話の続きを混ぜた台本を足し、返事をした割合・聞き流した割合を出す
  - 推奨: Sonnet・high以上
  - 依存: T15-1
- [ ] T15-4 【エージェント】`CONTRIBUTING.md`に、名前の一覧・会話中の時間・判定の基準の指示の設定と、聞き流しの確かめ方を書く
  - 推奨: Sonnet・medium以上
  - 依存: T15-3

## Phase 16: 走行と身振り
Phaseの推奨: Opus・high以上
- [ ] T16-1 【エージェント】`InputRouter`にkeyup・ウィンドウのblur・自動リピートの無視を加え、`DriveStateMachine`を押している間だけ動く方式に作り直す（押されているキーの集合、最後に押したキーを優先、離したらまだ押しているキーに戻る）。単体テストを書く（v7のT9-2）
  - 依存: T1-3
- [ ] T16-2 【エージェント】`DriveController`と`DriveOutput`（`SerialDriveOutput`・`RecordingDriveOutput`）を作り、`SerialLink`（Rust）を配線する：コマンドの設定、周期送信（80ms）、ポートの自動選択、書き込みの失敗での切断の検知、blur・切断・停止で`0,0`を送って周期送信を止める。機体の設定に`drive.enabled`（既定`false`）・`port`・速さを足す（v7のT9-3）
  - 依存: T16-1
- [ ] T16-3 【エージェント】走行中のマイクの停止（止まってから`drive.micResumeMs`で戻す）と、デバッグHUDの走行の状態・シリアルの接続状態を加える（v7のT9-4）
  - 依存: T16-2, T7-4
- [ ] T16-4 【エージェント】`GesturePlayer`を作る（imple 3節）：`shake`・`look_left`・`look_right`を旋回の向きと時間の並びに変えて`DriveStateMachine`に渡す、返事の最初の文を話し始めるときに1回だけ動かす、1回の時間・速さ・合計の上限（設定）、キー操作での中断と直後の待ち、身振りの停止（管理用API）と`drive.enabled`が`false`のときは無視、動き終えてから待ってマイクを戻す。`gesture`を使う場面の指示を、判定の基準と同じ設定のファイルに足す
  - 依存: T16-3, T15-1, T13-4
- [ ] T16-5 【エージェント】`CONTRIBUTING.md`に、走行と身振りの設定（`drive.enabled`の既定が`false`である理由、速さ、ポート、身振りの時間と上限）、開発機での確かめ方（`RecordingDriveOutput`とスタブの身振りの返事）を書く。Hardwareのリポジトリに置く、シリアルの形式（`serial: 1`、`"L,R\n"`）とArduinoの受信タイムアウトの説明の文案を、完了報告で示す
  - 推奨: Sonnet・medium以上
  - 依存: T16-4
- [ ] T16-6 【ユーザー】`nid-techtech/tekurobokun-hardware`を作り、ヘボコン版のArduinoのスケッチ（`tekurobokun-lite/arduino_sketch/`）と、T16-5の文案を置く。必要ならArduinoにスケッチを書き込み、機体にArduinoと履帯をつなぐ
  - 依存: T16-5

## Phase 17: 管理ページ
Phaseの推奨: Sonnet・high以上
- [ ] T17-1 【エージェント】`apps/admin`の土台を作る：素のTypeScript＋Vite、`tokens.css`、i18n（S03の文言を`admin.*`として辞書へ。辞書の`launcher.*`のうち使うものを移す）、マスターSVGからのファビコン、Workersの`/admin`での静的配信。ランチャーの`view.ts`・`format.ts`・`qr.ts`を移し、Tauriの部分は使わない
  - 依存: T13-4
- [ ] T17-2 【エージェント】管理ページの画面を作る：端末の一覧と登録の解除、入力元のラジオ、マイクの一時停止と再開、会話のリセット、身振りの停止、サービスの行（状態だけ。ttsは休止なら［声を起こす］）、機体がつながっていない帯とサービスが応答しない帯、登録コードの面（QR・文字・残り時間・新しいコード・スマホの画面いっぱいの拡大）、今月の検索回数と会話ログの件数、JSON Linesの書き出し、できごとの一覧。390幅が基準で、1280幅以上は2列にする
  - 推奨: Opus・high以上
  - 依存: T17-1, T16-4
  - 画面: S03a, S03b, S03c, S03d, S03e
- [ ] T17-3 【エージェント】`apps/launcher`をなくす：コード、`config/launcher.default.json`、アイコンの生成の対象（`launcher:icons`）、タスクスケジューラのスクリプト、辞書の使わない`launcher.*`、checkコマンドとCIの参照
  - 依存: T17-2
- [ ] T17-4 【エージェント】`CONTRIBUTING.md`に、管理ページの開発（`wrangler dev`での開き方、Accessの確認を外す設定）を書き、ランチャーの節を消す
  - 推奨: Sonnet・medium以上
  - 依存: T17-3

## Phase 18: 本番への切り替えと、会場と同じ条件での通し
Phaseの推奨: Sonnet・high以上
- [ ] T18-1 【エージェント】本番の設定（カスタムドメイン`tekuroboapi.nid-techtech.com`、Accessのチームのドメインと`aud`、Containersの本番の設定）を`wrangler.jsonc`に書き、`CONTRIBUTING.md`に本番の手順（トンネルのDNSレコードからの付け替え、Accessのアプリケーションの作り方（`/admin`と管理用APIのパス、許可するメールアドレス）、`wrangler secret put`、`wrangler deploy`）を書く。バックエンドPC・whisper-server・名前付きトンネル・Chrome Remote Desktopの節を消す
  - 依存: T17-4
- [ ] T18-2 【ユーザー】トンネルの`tekuroboapi.nid-techtech.com`のDNSレコードを消し、バックエンドPCのcloudflaredとランチャーを止める。Accessのアプリケーションを作り（許可する人はSPEC v9の9節で決める）、`ANTHROPIC_API_KEY`を`wrangler secret put`で入れ、`wrangler deploy`する
  - 依存: T18-1
- [ ] T18-3 【ユーザー】スマホで管理ページを開き、機体（QR）・タブレット・スマホ（コード）を登録し直す。consoleのPWAを入れ直さずに使えるかを確かめる（使えなければ入れ直す）
  - 依存: T18-2
- [ ] T18-4 【ユーザー】会場と同じ条件を用意する：モバイルルーター（なければスマホのテザリング）に、機体・タブレット・スマホをつなぐ
  - 依存: T18-3

## Phase 19: 公開の準備（System 3.0.0）
Phaseの推奨: Sonnet・high以上
- [ ] T19-1 【ユーザー】掲示とREADMEの注意事項の文言（声はCloudflare（Workers AI）へ、文字にした発言と検索語はAnthropicへ送ること、会話ログは最大3か月保存すること）を決める
  - 依存: W18-3
- [ ] T19-2 【エージェント】READMEとGitHubのAbout欄の文案を書き直す（v9の構成、外部に送るもの、会話の記録と保存期間、コード署名がないこと、互換表（System・protocol・serial・Hardware rev・周辺環境の版。0.1.0・1.0.0・2.0.0・3.0.0の行））。`CONTRIBUTING.md`の古い記述を直す
  - 依存: T19-1
- [ ] T19-3 【エージェント】3.0.0のリリース準備をする（`CHANGELOG.md`、バージョン、`timeline.md`に「リリース準備 3.0.0（プランアセット v10）」、機体アプリの`tauri build`と`wrangler deploy --dry-run`の確認）。コミットメッセージとコマンドの提示で停止する
  - 依存: T19-2
