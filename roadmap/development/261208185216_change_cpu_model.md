# 仕様変更：機体のCPUの型番を直す（Core m7-7Y25 → Core m7-6Y75）

- 状態: 承認済み（新版 261208185540、プランアセット v10）
- 対象: プランアセット v9 → v10、imple・tasks・walk（261208173022）→ 新版
- きっかけ: ユーザーが直したスペックシート（`tekurobokun_SPEC.md`）と`tekurobokun_system_const.html`が、リポジトリのルートに置かれた。機体のCPUの型番は、v8までCore m7-7Y25と書いていたが、正しくはCore m7-6Y75（同じ2コア4スレッド・TDP 4.5Wの世代違い）。性能の前提は変わらず、要件・設計・インターフェース・tasks・walkの構成は変わらない

## ルートのファイルとv9の差分

- SPEC：冒頭の「変更点の要約」にCPUの訂正の行を足し、同じ節の「機体（Core m7）」を「機体（Core m7-6Y75）」に、1節の「機体（Core m7-7Y25）」を「機体（Core m7-6Y75、2コア4スレッド・TDP 4.5W・Intel HD 515）」にした
- system_const：機体の箱の見出しを「機体（Core m7-6Y75）」にした
- **ほかに、v9の取り込み時に直した2か所が、claude.aiの元の書き方に戻っている**（`261208172543_change_cloudflare.md`の「取り込むときに直すこと」）
  1. 公開ホスト名が`tekuroboapi.nid-techtech.com`から`tekurobo.nid-techtech.com`に戻っている（SPEC 4節「ドメイン」・10節、system_constのWorkerの箱）
  2. 2節「話しかけられたときだけ返事をする」の返事の形式が`{reply, say, emotion, gesture}`から`{reply, say, emotion, search}`に戻っている

  ルートのファイルはv9の取り込み前の版をもとに直したものと見て、**この2か所はv9のまま（`tekuroboapi`・`gesture`）とし、CPUの訂正だけを取り込む**ことを提案する

## 変更内容

### プランアセット v10

- `tekurobokun_SPEC_v10.md`：v9にCPUの訂正（上の3か所）だけを加える。見出しの版の表記は「v10」にし、「元のバージョン」はv9とする
- `tekurobokun_system_const_v10.html`：v9の機体の箱の見出しを「機体（Core m7-6Y75）」にする
- `brand`・`tokens`・`icon_master`・`mock_S01〜S03`：v9と同じ内容で、ファイル名だけv10にする

### imple・tasks・walk（新タイムスタンプ）

- 項目の追加・削除・並べ替えはしない。IDとチェック状態、引き継ぎメモはそのまま
- 冒頭の対象の記述（imple：`SPEC_v9.md`・プランアセット v9）をv10にし、この変更への参照を足す。各項目の中の「v9で廃止」「SPEC v9の7節」などは、当時の記録として残す（7節の中身は変わらない）
- 実施時に足したこと：imple 3節の正本のファイル名（system_const・モック）をv10にした。未着手のT19-3の「リリース準備 3.0.0（プランアセット v9）」をv10にした（3.0.0はv10の構成で出すため）

### リポジトリの文書

- `README.md`：動作環境の表の「Core m7-7Y25で確認」を「Core m7-6Y75で確認」に直す（T19-2で全面的に書き直すが、それまでの間も誤りを残さない）
- `docs/reference/tekurobo_full_vision_spec.md`：2か所の「Core m7-7Y25」を「Core m7-6Y75」に直す
- コード（`apps/robot`のコメント「Core m7」）・`CONTRIBUTING.md`は型番を書いていないため、変えない

### 記録

- `timeline.md`に「プランアセット v10：機体のCPUの型番を直す」の行を追記する
- ルートの`tekurobokun_SPEC.md`・`tekurobokun_system_const.html`は、取り込み後に消す（ユーザーが消す）

## 影響

- 実装・検証の中身は変わらない。次に着手する項目はT13-2のまま
- checkコマンドの「`docs/brand/`と`specs/`の一致」が版番号の付いたファイル名を見ている場合は、v10で通ることを確かめる
