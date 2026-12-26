# ゲームと連携

[← README](../README.ja-JP.md) | [English](../integrations.md)

コンパニオンに新しいツールを渡し、一緒にゲームを遊ぶ方法。

## MCP 接続

MCP サーバーのツールをコンパニオンに追加できます：**コンパニオン → 編集 →
MCP 接続 → 接続を追加**。どの頭脳でも、通話でもテキストチャットでも
使えます。

- **URL にあるサーバー**：名前と URL を入力します。サインインを求められる
  サーバーは **サインイン** を押し、固定のトークンを受け取るサーバーは
  **Bearer トークン** に入力します。
- **コマンドで起動するサーバー**：**サーバー** を JSON 設定に切り替え、
  サーバーの手順にあるエントリを貼り付けます。例：
  `{ "time": { "command": "uvx", "args": ["mcp-server-time"] } }`。
  あなたのコンピューター上で、あなたのユーザー権限のまま動くため、
  信頼できるサーバーだけを追加してください。

**テスト** でサーバーのツールを一覧表示できます。

## Minecraft ボット

コンパニオンが自分のプレイヤーとしてあなたの Minecraft（Java 版）ワールドに
参加できます。音声で指示すると本当にプレイし、ワールドの出来事に声で反応
します。ボットはゲームの隣で動くサイドカープロセスです。デスクトップアプリの
ダウンロードには含まれないため、ソースをチェックアウトして実行します（Node 22 以上）：

```bash
cd game_integrations/minecraft
npm ci          # 初回と、更新のたびに
node index.js --port <LANポート> --username <コンパニオンの名前>
```

Minecraft 26.1.2 までのワールドに参加できます。より新しいバージョンを試す
方法は下のガイドにあります。採掘・クラフト・建築・戦闘に加えて、畑仕事、
動物の繁殖、釣り、ポーションの醸造、村人との取引、装備のエンチャントと修理、
看板の設置、あなたの護衛もできます。

その後、コンパニオンの **Minecraft ボット** を有効にし（コンパニオン →
編集）、**ゲーム** タブで設定します：あなたのゲーム内の名前と、ボットの
プランナーを動かす場所（Grok、OpenAI、Claude、ローカルサーバー）。
セットアップ・設定・アーキテクチャ・安全上の注意の詳細：
**[game_integrations/minecraft/README.md](../../game_integrations/minecraft/README.md)**（英語）。

## ゲーム（Neuro API）

Rexclaw は、Neuro-sama のゲーム連携が使うオープンなプロトコル
**[Neuro API](https://github.com/VedalAI/neuro-sdk)** に対応しています。
これに対応したゲームや MOD なら、コンパニオンが通話であなたと話しながら
プレイできます。向いているのはターン制のゲーム（カードゲーム、デッキ構築、
ボードゲーム、ローグライク、ノベルゲーム）です。1 手ごとにモデルが 1 秒以上
かかるため、速いアクションゲームには向きません。

連携はゲームに入れる MOD です。公式：
[Slay the Spire 2](https://github.com/VedalAI/neuro-sts2)、
[Inscryption](https://github.com/VedalAI/neuro-inscryption)、
[Buckshot Roulette](https://github.com/VedalAI/neuro-buckshotroulette-reference)、
[Hollow Knight](https://github.com/VedalAI/neuro-hollow-knight)、
[Pokémon Platinum](https://github.com/VedalAI/neuro-pokemon-platinum)。
コミュニティ製の MOD は
[Neuro SDK の README](https://github.com/VedalAI/neuro-sdk#community-maintained)
にあります。

1. コンパニオンの **ゲーム** をオンにします（コンパニオン → 編集 → ツール）。
2. ゲームを `ws://localhost:8990/game` に向けます（多くは環境変数
   `NEURO_SDK_WS_URL` で設定）。Neuro の既定アドレスを使う MOD には、
   **ゲーム** タブの **ws://localhost:8000 でも待ち受ける** にチェックを入れます。
3. そのコンパニオンと通話を始めて遊びます。通話していないとき MOD は
   あなたを待ちますが、ゲームタブでチャットでのプレイ継続も選べます。

**内蔵ゲーム：** レックスモー・レイド（昼と夜の 3D ミッション。レックスモー号の大砲はあなたが狙って撃ち、コンパニオンはあなたの命令を受けて闇の中の航路を導く）、ブロードサイド！（3D の海戦）、
チェス、ヘッズアップのホールデム、四目並べ、ライアーズダイス、ブラックジャック、
クレイジーエイト、板歩き、じゃんけん、三目並べ。ゲームタブの一覧から開け、
クルーが本人の声で茶々を入れます。

**自作ゲーム：** ゲームは `game.json` を置いたフォルダです。拡張機能も
自分のゲームを追加したり、`api.connect_game()` でつないだりできます。詳しくは
[web/public/games/README.md](../../web/public/games/README.md)（英語）。
他のマシンからサーバーに接続できる場合は `REXCLAW_GAMES_TOKEN` を設定し、
アドレスに `?token=<その値>` を付けてください。
