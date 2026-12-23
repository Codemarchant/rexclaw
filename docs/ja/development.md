# 開発

[← README](../README.ja-JP.md) | [English](../development.md)

ソースからの実行、コードの構成、拡張機能の作り方。

```
server/   FastAPI + SQLite バックエンド     → 編集して再起動（または uvicorn --reload）
web/src/  React + Vite フロントエンド       → 編集後 npm run build
desktop/  Electron シェル（デスクトップアプリ） → npm start。パッケージ化は desktop/README.md
data/     DB・画像・アバターパック          → ただのデータ、ビルド不要
```

- フロントエンドのホットリロード開発：`cd web && npm run dev` →
  http://localhost:5990 （uvicorn バックエンドも**起動している必要が
  あります**。Vite が `/api`・`/assets`・`/files` をポート 8990 に
  プロキシします）。
- IDE デバッグ設定（PyCharm）：uvicorn CLI の代わりに `debug_server.py`
  を実行してください。
- データベースは `data/rexclaw.sqlite3` のプレーンな SQLite です。お好みの
  クライアントで開けます（PyCharm の Database パネル、DB Browser for
  SQLite、`sqlite3`）。

## アーキテクチャ

```
browser ── WebSocket ──► xAI / OpenAI Realtime   （音声対音声の通話：短命トークンで直接接続）
browser ── WebSocket ──► FastAPI :8990           （音声セットアップ：音声認識 → 頭脳 → 声）
browser ── fetch ──────► FastAPI :8990           （セッション・メモリ・画像生成・設定）
FastAPI ── HTTP(S) ────► 各プロバイダー、またはこのマシン上のモデルサーバー
FastAPI ── SQLite + ローカルファイル             （data/rexclaw.sqlite3, data/files/）
```

## 拡張機能

アプリ本体のコードに手を入れずに、独自のコンパニオン用ツールを追加できます。
拡張機能は `plugin.json` と `__init__.py` を含むフォルダで、`data/plugins/`
か、設定 → 拡張機能 で指定したフォルダに置きます。拡張機能はアプリの起動時に
読み込まれ、アプリと同じ権限で動作するので、信頼できるものだけを使ってください。

```python
# data/plugins/dice/plugin.json: {"id": "dice", "name": "Dice", "rexclaw_api": 1}
import random

def setup(api):
    api.add_companion_toggle('Dice roller')           # 各コンパニオンのツール欄にスイッチ
    api.add_tools(
        lambda con, agent, surface, origin: [{         # surface: 'voice' または 'text'
            'type': 'function', 'name': 'roll_dice', 'description': 'Roll an N-sided die.',
            'parameters': {'type': 'object', 'properties': {'sides': {'type': 'integer'}}}}],
        lambda name, args, ctx: {'result': random.randint(1, int(args.get('sides') or 6))})
```

アップデート後も動作させるには `api` の呼び出しだけを使ってください（アプリ
内部のモジュールは変わることがあります）。API の一覧（ルート、ページ、
イベント、録音スクリプトのディレクティブ、音声エンジン、ゲーム）は
`server/plugins.py` にあります。
