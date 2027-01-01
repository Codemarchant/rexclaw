<div align="center">

<h1>Rexclaw Companions</h1>

<h3>あなたのパソコンで暮らし、声で応えてくれるアニメ調コンパニオン。</h3>

リアルタイムの音声、長く残る記憶、話した内容に反応する表情。<br>
Grok、OpenAI、Claude、Gemini で動かすことも、すべてを自分のパソコンの中だけで動かすこともできます。

[English](../README.md) | 日本語

[![最新リリース](https://img.shields.io/github/v/release/Codemarchant/rexclaw?label=release&color=e0483e)](https://github.com/Codemarchant/rexclaw/releases/latest)
[![Windows、macOS、Linux](https://img.shields.io/badge/runs%20on-Windows%20%7C%20macOS%20%7C%20Linux-2b6e73)](ja/getting-started.md)
[![MIT ライセンス](https://img.shields.io/badge/licence-MIT-4b5c8a)](../LICENSE)

**[Windows 版をダウンロード](https://github.com/Codemarchant/rexclaw/releases/latest)** · [macOS](https://github.com/Codemarchant/rexclaw/releases/latest) · [Linux](https://github.com/Codemarchant/rexclaw/releases/latest) · [Docker](ja/getting-started.md#docker) · [ドキュメント](#ドキュメント)

<img src="media/crew.webp" width="100%" alt="それぞれの家で話す Ara、Eve、Rex、Sal、Leo。3D と 2D の姿が切り替わります。" />

<sub>Ara、Eve、Rex、Sal、Leo は最初からアプリに入っています。3D と 2D のどちらでも。映像は Rexclaw の画面をそのまま撮影したものです。</sub>

</div>

相手を選んで **開始** を押したら、あとは話すだけ。途中でさえぎっても、画面を見せても、
もう 1 人を通話に呼んでもかまいません。来週になっても会話を覚えていて、予定を決めて
おけば、向こうから電話をかけてくることもあります。

無料のオープンソースで、会話はあなたのディスク上のファイルに保存されます。

## 会話についてくる表情

<img src="media/faces.webp" width="100%" alt="2D の表情が変わる様子。星の目、ハートの目、照れてぎゅっと閉じた目、ぐるぐる目、しかめ面、驚いた顔。" />

唇は声に、手は言葉に、顔は話の中身に合わせて動きます。どの見た目も、プレビューを
見ながら表情をひとつずつ、しっくりくるまで調整できます。豊かな表情には小さな判断
モデルを使います。[設定でオンにしてください](ja/getting-started.md#初回起動)。

## 一緒に過ごす場所

<table>
<tr>
<td width="50%"><img src="media/scenes.webp" width="100%" alt="オペラハウス、Ara のカフェ、Rex の船室、Eve の部屋、Sal の小屋をゆっくり見回す映像。" /></td>
<td width="50%"><img src="media/styles.webp" width="100%" alt="Ara のカフェが、油絵、水彩、漫画インク、リソグラフ、ピクセルアートに塗り替わる映像。" /></td>
</tr>
<tr>
<td valign="top"><b>家を訪ねる。</b>全員に、歩き回れる自分の居場所があります。自作の 3D シーンも読み込めます。VR ヘッドセットなら、その場に一緒に立てます。</td>
<td valign="top"><b>景色ごと塗り替える。</b>油絵、水彩、漫画インク、リソグラフ、ピクセルアート。話しながらその場で変わります。雨や雪、桜の花びらも降らせられます。</td>
</tr>
</table>

デスクトップアプリなら、ウィンドウの外にも出てきます。ほかのアプリの上に浮かべておく
ことも、通話の合間に画面の下を歩き回らせることもできます。

## クルー紹介

| コンパニオン | どんな人？ |
|---|---|
| **Eve** | カフェインとりすぎの新米リサーチャー。返事より先にリアクションが出て、良い発見には本気で興奮します。 |
| **Ara** | あたたかく辛抱強い、お姉さん気質。長い一日の終わりに聞きたい、落ち着いた声。 |
| **Rex** | 半分ロブスター、半分海賊、根っからの操舵手。あなたを「キャプテン」と呼び、帳尻が合うと歌います。 |
| **Sal** | 自分がソフトウェアだと知っていて、それを気にしない哲学的なカエル。沈黙も苦になりません。 |
| **Leo** | ベテランの舞台監督。威厳があり、落ち着いていて、きっかけに遅れたことがありません。 |

どこを変えてもかまいません。まっさらな状態から自分だけの 1 人を書くこともできます。

## はじめかた

**1. インストール。** [最新リリース](https://github.com/Codemarchant/rexclaw/releases/latest)
をダウンロードして起動します。Python も Node も Docker も要りません。

| システム | ファイル |
|---|---|
| Windows 10 / 11 | `Rexclaw-<version>-win-setup.exe` |
| macOS 14 以降（Apple Silicon） | `Rexclaw-<version>-mac-arm64.zip` |
| Linux x64 | `Rexclaw-<version>-linux-x64.tar.gz` |

**2. 声を用意する。** どれか 1 つを選びます。

| こうしたい | 必要なもの | 設定する場所 |
|---|---|---|
| いちばん早く始めたい | SuperGrok または X Premium のサブスクリプション、もしくは [x.ai/api](https://x.ai/api) の xAI API キー | **設定 → xAI 接続** で **Grok でサインイン** を押すか、キーを貼り付けます |
| OpenAI、Claude、Gemini、ElevenLabs、Fish Audio などを使いたい | そのプロバイダーの API キー | **設定 → モデルとプロバイダー → 接続を追加** |
| すべて自分のパソコンで動かしたい | ダウンロードボタンひとつ、または LM Studio や Ollama。キーは不要です。 | 同じ画面の **このコンピューター** です。詳しくは[ローカルモデルのガイド](local-models.md)（英語） |

**3. 話しかける。** **ボイス** を開き、コンパニオンを選んで **開始** を押します。次からは
**前回を再開** を押すと、同じ会話の続きから話せます。

Rexclaw 自体は無料です。使った分だけプロバイダーに支払い、ローカルモデルなら費用は
かかりません。ひとつだけ注意があります。API キーで使う Grok Realtime は、通話がつながって
いるあいだ 1 分あたり約 $0.05〜0.08 かかるので、終わったら通話を切ってください。
[コストについて詳しく](ja/providers.md#コスト)。

<details>
<summary><b>ソースや Docker で動かす</b></summary>

ソースから（Python 3.10 以降と Node.js が必要です）：

```bash
git clone https://github.com/Codemarchant/rexclaw.git && cd rexclaw
./run.sh        # Linux、macOS、WSL
run.bat         # Windows
```

Docker の場合：

```bash
git clone https://github.com/Codemarchant/rexclaw.git && cd rexclaw
docker compose up -d
```

どちらも http://localhost:8990 を開きます。

</details>

## 一緒にできること

**好きなやり方で話す。** 「ヘイ、イヴ」のようなウェイクフレーズで始めて、テキストで続け、
あとでまた声に戻れます。通話に人数を増やせば、コンパニオン同士でも話します。

**用事を片づける。** ウェブ検索、画面の確認、書類の読み込み、画像や動画の作成ができ、
自前の [MCP サーバー](ja/integrations.md#mcp-接続)も使えます。

**遊ぶ。** チェス、ポーカー、海賊の襲撃戦などが入っています。
[Minecraft のワールド](ja/integrations.md#minecraft-ボット)に参加したり、Slay the Spire 2 など
[Neuro-sama 対応のゲーム](ja/integrations.md#ゲームneuro-api)を遊んだりもできます。

**魅せる。** カラオケで歌い、ボイスメッセージを録り、会話を漫画のページにし、配信中は
Twitch や YouTube のチャットを読みます。

追加機能の多くはコンパニオンごとにオンにする方式なので、頼んだものだけが動きます。
残りは[機能一覧](ja/features.md)をどうぞ。

## 自分だけの 1 人に

[VRoid Studio](https://vroid.com/studio) で作ったキャラクター、変換した VRChat アバター、
[Iki](https://github.com/zeikar/iki) でリグを付けた 2D の絵、1 枚の画像。どれでも使えます。
衣装とジェスチャーと居場所を用意したら、丸ごと 1 つのファイルに書き出して共有できます。
作り方は[アバターガイド](ja/avatars.md)にあります。

## ドキュメント

| ガイド | 内容 |
|---|---|
| [はじめかた](ja/getting-started.md) | インストール、更新、Docker、最初の通話 |
| [モデル・プロバイダー・コスト](ja/providers.md) | 音声セットアップ、画像と動画のエンジン、費用 |
| [ローカルモデル](local-models.md)（英語） | すべてを自分のパソコンで動かす |
| [機能一覧](ja/features.md) | できることのすべて |
| [アバター](ja/avatars.md) | 3D と 2D のキャラクター、衣装、共有 |
| [VR・スマホ・タブレット](ja/vr.md) | ヘッドセットと、ほかの端末からの通話 |
| [ゲームと連携](ja/integrations.md) | MCP、Minecraft、Neuro API |
| [開発](ja/development.md) | ソースからのビルド、構成、拡張機能 |

## 参加する

不具合やアイデアは [Issue](https://github.com/Codemarchant/rexclaw/issues) へどうぞ。
あなたのデスクが少しでもにぎやかになったなら、
[コーヒーをおごって](https://buymeacoffee.com/codemarchant)いただけるとうれしいです。

Odoo をお使いなら、[RexClaw Companions for Odoo](https://apps.odoo.com/apps/modules/19.0/odoo_rexclaw_companions)
でクルーを業務ソフトの中に迎えられます。

## ライセンス

コードは [MIT](../LICENSE) です。同梱のボディモーションモデルは
[独自のライセンス](../server/neural_motion/models/neural_model/LICENSE-MODEL.md)で、
非商用に限り無料です。Rexclaw は多くのすばらしいオープンソースの上に成り立っています。
一覧は[クレジット](ja/credits.md)にあります。
