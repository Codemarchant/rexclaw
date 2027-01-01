// Japanese UI dictionary. Keys are the English source strings passed to _t()
// — a missing key falls back to English, so partial coverage degrades
// gracefully. Model-facing strings (the "[System]:" call notes injected into
// the LLM context) are deliberately NOT translated: what the model receives
// stays English regardless of the UI language.
export const JA = {
  // ── App chrome ────────────────────────────────────────────────────────
  "Voice": "ボイス",
  "Chat": "チャット",
  "Games": "ゲーム",
  "Memories": "メモリ",
  "Settings": "設定",
  // First-run "no API key" banner
  "Companions talk through your own xAI (Grok) account: an API key billed by usage, or your SuperGrok or X Premium subscription.":
    "コンパニオンとの会話にはご自身の xAI（Grok）アカウントを使用します。利用量に応じて課金される API キーか、SuperGrok または X Premium のサブスクリプションを使えます。",
  "Add a key or sign in with Grok in Settings to get started - or run them on another provider or models on this computer (Settings → Models & providers).":
    "設定でキーを追加するか、Grok でサインインすると使い始められます。ほかのプロバイダーやこのコンピューター上のモデルで動かすこともできます（設定 → モデルとプロバイダー）。",
  "Get a key": "キーを取得",
  "Open Settings": "設定を開く",
  "Immersive": "没入モード",
  "Immersive view — hide all UI for a full-screen avatar (H · Esc to exit)":
    "没入ビュー — UI をすべて隠してアバターを全画面表示（H で切替 · Esc で終了）",
  "Immersive view — hide all UI (H · Esc to exit)":
    "没入ビュー — UI をすべて隠す（H で切替 · Esc で終了）",

  // ── Desktop mascot (pop-out overlay) ──────────────────────────────────
  "Pop out — float the avatar in a small always-on-top window":
    "ポップアウト — アバターを小さな最前面ウィンドウに切り離す",
  "Drag to move": "ドラッグで移動",
  "Always on top": "常に最前面",
  "Cycle window size — or scroll on the avatar for fine control":
    "ウィンドウサイズを切り替え — アバター上でスクロールすると微調整できます",
  "Transcript": "トランスクリプト",
  "Drop files to attach": "ここにドロップしてファイルを添付",
  "Open the transcript in its own window": "トランスクリプトを別ウィンドウで開く",
  "Waiting for an active call…": "通話の開始を待っています…",
  "Start or resume a call in the app (or the desktop avatar) and the conversation appears here.":
    "アプリ（またはデスクトップのアバター）で通話を開始・再開すると、会話がここに表示されます。",
  "Back to the app window": "アプリウィンドウに戻る",
  "Ghost mode — clicks pass through the window; the avatar steps out of the cursor's way":
    "ゴーストモード — クリックはウィンドウを素通りし、アバターはカーソルを避けてフェードします",
  "Could not open picture-in-picture: %s":
    "ピクチャーインピクチャーを開けませんでした: %s",

  // ── Settings: HTTPS / LAN access ──────────────────────────────────────
  "VR headset & other devices (HTTPS)": "VR ヘッドセット・他のデバイス（HTTPS）",
  "Turn this on to use Rexclaw on other devices on your WiFi: in VR from a headset's browser (Quest, Pico), or on a phone or tablet (iPhone, iPad, Android), where you can also add it to the home screen. Open the URL shown here on the device and accept its one-time certificate warning. If the system firewall asks, allow access. Switching it on restarts the app's server in HTTPS mode and reloads this window.":
    "オンにすると、同じ WiFi 上の他のデバイスで Rexclaw を使えます。ヘッドセットのブラウザ（Quest、Pico）から VR で、またはスマートフォンやタブレット（iPhone、iPad、Android）で利用でき、ホーム画面に追加することもできます。ここに表示される URL をデバイスで開き、初回のみ表示される証明書の警告を承認してください。システムのファイアウォールに確認されたら、アクセスを許可してください。オンにするとアプリのサーバーが HTTPS モードで再起動し、このウィンドウが再読み込みされます。",
  "Serve over HTTPS on WiFi": "WiFi 上で HTTPS 配信",
  "Open this URL on the device (headset, phone, tablet)":
    "この URL をデバイス（ヘッドセット・スマホ・タブレット）で開く",
  "On": "オン",
  "Off": "オフ",

  // ── Shared bits ───────────────────────────────────────────────────────
  "Loading…": "読み込み中…",
  "Ready": "準備完了",
  "Connecting…": "接続中…",
  "Live": "通話中",
  "Muted (live)": "ミュート中（通話中）",
  "Ending…": "終了中…",
  "Ended": "終了",
  "Error": "エラー",
  "Error:": "エラー：",
  "Dismiss": "閉じる",
  "History": "履歴",
  "Resume": "再開",
  "Resume %s": "%s を再開",
  "Resume last": "前回を再開",
  "Start": "開始",
  "End": "終了",
  "Send": "送信",
  "Save": "保存",
  "Cancel": "キャンセル",
  "Edit": "編集",
  "Add": "追加",
  "Remove": "削除",
  "Replace": "差し替え",
  "Upload": "アップロード",
  "None": "なし",
  "Low": "低",
  "Medium": "中",
  "Auto": "自動",
  "High": "高",
  "messages": "件のメッセージ",
  "Name": "名前",
  "Compacting context…": "コンテキストを圧縮中…",
  "summarising…": "要約中…",
  "Over the threshold — the summary is being written in the background; the counter resets once it is applied at the next quiet moment.":
    "しきい値を超えています — バックグラウンドで要約を作成中です。次の静かなタイミングで適用されるとカウンターがリセットされます。",
  "Type a message…": "メッセージを入力…",
  "Upload failed": "アップロードに失敗しました",
  "Save failed": "保存に失敗しました",
  "Delete failed": "削除に失敗しました",
  "unknown": "不明",
  "unknown error": "不明なエラー",

  // ── Voice view ────────────────────────────────────────────────────────
  "No previous sessions yet.": "まだセッション履歴はありません。",
  "Hide history": "履歴を隠す",
  "The companion's prompt, persona or memories changed — refresh this conversation to use the latest version":
    "コンパニオンのプロンプト・人格・記憶が変更されました — この会話を更新して最新版を使う",
  "The companion's prompt, persona or memories have changed since this conversation's context was set up, and the ongoing chat is still using the older version.\n\nRefresh it? Your next message will re-send the full conversation once (extra tokens for that one turn), and every reply after that uses the latest version.":
    "この会話のコンテキストが設定されて以降、コンパニオンのプロンプト・人格・記憶が変更されましたが、進行中のチャットはまだ古い版を使っています。\n\n更新しますか？ 次のメッセージで会話全体が一度だけ再送信され（そのターンのみトークンが追加でかかります）、以降の返答はすべて最新版を使います。",
  "Could not refresh the prompt": "プロンプトを更新できませんでした",
  "Show history": "履歴を表示",
  "Switch to face view": "顔アップ表示に切り替え",
  "Switch to full body (drag to rotate, scroll to zoom, Shift + drag to move; in a group call, Shift + drag a companion to move just them, right-drag to turn, scroll while holding to resize)":
    "全身表示に切り替え（ドラッグで回転、スクロールでズーム、Shift＋ドラッグで移動。グループ通話ではコンパニオンを Shift＋ドラッグでそのコンパニオンだけ移動、右ドラッグで向きを変更、つかんだままスクロールでサイズ変更）",
  "Disable walk mode": "歩行モードを無効化",
  "Enable walk mode (WASD / arrow keys — number keys pick which character to move in a group call)":
    "歩行モードを有効化（WASD／矢印キー — グループ通話中は数字キーで操作キャラを選択）",
  "Hide walk mode settings": "歩行モード設定を隠す",
  "Walk mode settings (mode, reset, position)": "歩行モード設定（モード・リセット・位置）",
  "Walk": "歩行",
  "Moves the companion. It stays facing however it stopped, so you can pose it":
    "コンパニオンを移動させます。停止した向きのままになるので、ポーズ付けができます",
  "Camera - auto follow": "カメラ（自動追従）",
  "Walks the companion like Walk, while the camera directs itself: it follows them from the front in a wide shot that shows the room, and now and then moves in to waist-up or the face for a while when they finish a line. Drag or zoom to take the camera back until the next shot":
    "「歩行」と同じようにコンパニオンを歩かせながら、カメラが自動で演出します。部屋全体が見える引きのショットで正面からコンパニオンを追いかけ、話し終えたときに、ときどき上半身や顔のショットにしばらく寄ります。ドラッグやズームをすると、次のショットまでカメラを自分で操作できます",
  "Camera": "カメラ",
  "Flies the camera itself; companions untouched":
    "カメラ自体を移動させます。コンパニオンには影響しません",
  "Walk as me": "自分で歩く",
  "First person as your own avatar (Settings → Your avatar): WASD walks you, drag to look around, look down to see your body. With no avatar set you walk as an unseen camera at eye height":
    "自分のアバター（設定 → あなたのアバター）として一人称視点で歩きます。WASDで移動、ドラッグで見回し、下を向くと自分の体が見えます。アバター未設定の場合は、目の高さの見えないカメラとして歩きます",
  "Face me when I'm close": "近づいたらこちらを向く",
  "When you come within a few metres, companions turn their head and shoulders toward you, over whatever they're doing, talking included. Works with every movement mode and in VR":
    "数メートル以内に近づくと、コンパニオンが何をしていても（話している最中も）頭と肩をこちらに向けます。すべての移動モードとVRで機能します",
  "Reset to this scene's default position (discards any hand-placed spot) and its default camera framing":
    "このシーンのデフォルト位置（手動配置は破棄されます）とデフォルトのカメラアングルにリセットします",
  "Reset to default": "デフォルトにリセット",
  "Make the CURRENT position/facing this scene's new default spawn point for everyone":
    "現在の位置・向きを、このシーンの新しいデフォルトスポーン地点として全員に適用します",
  "Set as default": "デフォルトとして設定",
  "facing": "向き",
  "Could not save the default position.": "デフォルト位置を保存できませんでした。",
  "Enter MR/VR — passthrough mixed reality (toggle Virtual/Passthrough on the in-headset panel)":
    "MR/VR に入る — パススルー複合現実（ヘッドセット内パネルでバーチャル／パススルーを切替）",
  "Enter VR — stand with your companion in a headset (passthrough MR unavailable on this browser)":
    "VR に入る — ヘッドセットでコンパニオンと同じ空間へ（このブラウザではパススルー MR は利用不可）",
  "Hide manual triggers": "手動トリガーを隠す",
  "Show manual emotion/gesture triggers": "感情／ジェスチャーの手動トリガーを表示",
  "Hide agent selector + call controls": "エージェント選択と通話コントロールを隠す",
  "Show agent selector + call controls": "エージェント選択と通話コントロールを表示",
  "Hide transcript (full-width avatar)": "トランスクリプトを隠す（アバターを全幅表示）",
  "Show transcript": "トランスクリプトを表示",
  "Type over the scene: one message box, full-width scene": "シーンの上で入力：入力欄ひとつ、シーンを全幅表示",
  "Back to the transcript sidebar": "トランスクリプトのサイドバーに戻す",
  "Show call status bar": "通話ステータスバーを表示",
  "The line under the top buttons: call status, context used and the affection meter. Off keeps the top of the scene clear.": "上部ボタンの下の行：通話の状態、使用中のコンテキスト、好感度メーター。オフにするとシーンの上部がすっきりします。",
  "Tokens used since the last summary rollup, over the configured auto-compact threshold.":
    "前回の要約以降に使用したトークン数／自動圧縮しきい値。",
  "Emotions": "感情",
  "Gestures": "ジェスチャー",
  "Custom Gestures": "カスタムジェスチャー",
  "2D gestures": "2D ジェスチャー",
  "(combo)": "（コンボ）",
  "(loops)": "（ループ）",
  "Outfit": "衣装",
  "Background": "背景",
  "Default Background": "デフォルト背景",
  "Imagine background": "Imagine 背景",
  "Mute": "ミュート",
  "Unmute": "ミュート解除",
  "Main avatar": "メインアバター",
  "Companion": "コンパニオン",
  "Walk control: %s": "歩行操作：%s",
  "Could not start VR: %s": "VR を開始できませんでした：%s",
  "Say something to get started.": "話しかけて会話を始めましょう。",
  "Type a message to get started.": "メッセージを入力して会話を始めましょう。",
  "Earlier messages not shown": "これ以前のメッセージは表示されていません",
  "Earlier messages exist on the server but are not loaded in this view.":
    "これ以前のメッセージはサーバーに保存されていますが、このビューには読み込まれていません。",
  "Generated image": "生成画像",
  "Generated video": "生成動画",
  "Reply was truncated by xAI: %s": "応答が xAI により途中で打ち切られました：%s",
  "Stopped searching after %s searches; this reply was written without them.":
    "%s 回検索したところで検索を止め、この返信は検索結果なしで書かれました。",
  "search limit": "検索上限",

  // ── Group calls ───────────────────────────────────────────────────────
  "Agent": "エージェント",
  "%s is in this call": "%s が通話に参加中",
  "Remove from call": "通話から外す",
  "Add another agent to the call": "通話にエージェントを追加",
  "Add agent to call…": "通話にエージェントを追加…",
  "Add the selected agent to this call": "選択したエージェントをこの通話に追加",
  "Start a call before adding another agent.": "エージェントを追加する前に通話を開始してください。",
  "Unknown agent.": "不明なエージェントです。",
  "That agent is already in the call.": "そのエージェントはすでに通話に参加しています。",
  "That companion is not currently in the call.": "そのコンパニオンは現在通話に参加していません。",
  "The main companion of this call cannot be removed — only the user can end the call itself.":
    "この通話のメインコンパニオンは外せません — 通話自体の終了はユーザーのみが行えます。",
  "Could not add the agent to the call.": "エージェントを通話に追加できませんでした。",
  "Another companion": "別のコンパニオン",
  "Assistant": "アシスタント",
  "User": "ユーザー",

  // ── Voice session errors / notices ────────────────────────────────────
  "Microphone unavailable — session is muted. You can type instead, or click Unmute to retry.":
    "マイクを利用できません — セッションはミュート中です。テキスト入力するか、「ミュート解除」で再試行できます。",
  "Microphone disconnected — session muted. Click Unmute to retry.":
    "マイクが切断されました — セッションをミュートしました。「ミュート解除」で再試行してください。",
  "Microphone setup failed: ": "マイクの初期化に失敗しました：",
  "Could not open WebSocket: ": "WebSocket を開けませんでした:",
  "Voice connection closed (%s)": "音声接続が閉じられました（%s）",
  "Voice connection closed (%s): %s": "音声接続が閉じられました（%s）：%s",
  "Voice connection lost and could not be reopened.": "音声接続が切断され、再接続できませんでした。",
  "Failed to start session": "セッションを開始できませんでした",
  "End the current voice session before starting a new one.":
    "新しいセッションを始める前に、現在の音声セッションを終了してください。",
  "Connect first before sending a typed message.": "メッセージを送る前に、まず接続してください。",
  "Tool dispatcher missing.": "ツールディスパッチャーがありません。",
  "Tool round-trip cap reached.": "ツール呼び出し回数の上限に達しました。",
  "The agent hit a problem: %s%s": "エージェントで問題が発生しました：%s%s",
  "The agent stalled mid-reply. Try rephrasing your request.":
    "エージェントが応答の途中で停止しました。言い方を変えて試してください。",
  "This conversation reached its maximum length and is ending.":
    "この会話は最大長に達したため終了します。",
  "Auto-compact failed: ": "自動圧縮に失敗しました：",
  "Compact skipped: ": "圧縮をスキップしました：",
  "Compacting context — try again in a moment.": "コンテキストを圧縮中です — 少し待ってからもう一度お試しください。",
  "Couldn't load tools from %s — %s. The agent won't be able to query your data this session.":
    "%s からツールを読み込めませんでした — %s。このセッションではエージェントはデータへ問い合わせできません。",
  "the MCP server": "MCP サーバー",
  "Daily token allowance reached.": "1日のトークン上限に達しました。",
  "Daily voice token allowance reached. Ending session.":
    "1日の音声トークン上限に達しました。セッションを終了します。",
  "You're approaching your daily voice token allowance.": "1日の音声トークン上限が近づいています。",

  // ── Text view ─────────────────────────────────────────────────────────
  "No previous chats yet.": "まだチャット履歴はありません。",
  "Start chat": "チャット開始",
  "Start new": "新規開始",
  "New chat": "新規チャット",
  "Light theme": "ライトテーマ",
  "Dark theme": "ダークテーマ",
  "Attach a file": "ファイルを添付",
  "Emoji": "絵文字",
  "Tokens used since the last summary rollup.": "前回の要約以降に使用したトークン数。",
  "No active chat session.": "アクティブなチャットセッションがありません。",
  "End the current chat before starting a new one.":
    "新しいチャットを始める前に、現在のチャットを終了してください。",
  "Failed to start chat session": "チャットセッションを開始できませんでした",
  "Chat request failed.": "チャットリクエストに失敗しました。",
  "Send failed": "送信に失敗しました",
  "Unknown server response.": "サーバーから不明な応答が返されました。",
  "Approaching your daily text-chat token cap.": "1日のテキストチャットのトークン上限が近づいています。",
  "Daily text-chat token allowance reached.": "1日のテキストチャットのトークン上限に達しました。",

  // ── Memories view ─────────────────────────────────────────────────────
  "Durable facts and conversation episodes your companions remember across sessions — yours to review or forget at any time.":
    "コンパニオンがセッションをまたいで記憶している事実と会話エピソードです — いつでも確認・削除できます。",
  "Search memories, keywords, tags…": "メモリ・キーワード・タグを検索…",
  "All": "すべて",
  "Facts": "事実",
  "Episodes": "エピソード",
  "Filter by scope": "スコープで絞り込み",
  "All scopes": "すべてのスコープ",
  "Core": "コア",
  "Recall": "リコール",
  "Nothing remembered yet — companions store durable facts and episodes here as you talk.":
    "まだ何も記憶されていません — 会話するうちに、コンパニオンがここに事実やエピソードを保存していきます。",
  "No memories match your filters.": "条件に一致するメモリはありません。",
  "episode": "エピソード",
  "fact": "事実",
  "transcript": "トランスクリプト",
  "hide transcript": "トランスクリプトを隠す",
  "all companions": "全コンパニオン",
  "Forget": "忘れる",
  "Could not load memories": "メモリを読み込めませんでした",
  "Export": "エクスポート",
  "Import": "インポート",
  "Shared only": "共有のみ",
  "Download memories as a JSON file (follows the companion filter)":
    "メモリを JSON ファイルとしてダウンロード（コンパニオンの絞り込みに従います）",
  "Import memories from an exported JSON file": "エクスポートした JSON ファイルからメモリをインポート",
  "Export failed": "エクスポートに失敗しました",
  "Import failed": "インポートに失敗しました",
  "Not a valid JSON file.": "有効な JSON ファイルではありません。",
  "Imported %s memories (%s duplicates skipped).": "%s 件のメモリをインポートしました（重複 %s 件をスキップ）。",
  "Skipped memories of unknown companions: %s. Create them, then import again.":
    "存在しないコンパニオンのメモリをスキップしました: %s。コンパニオンを作成してから、もう一度インポートしてください。",
  // Memory Galaxy
  "View": "表示",
  "List view": "リスト表示",
  "List": "リスト",
  "Galaxy": "銀河",
  "See memories as a star map, grouped by what they're about": "メモリを話題ごとにまとめた星図として表示",
  "Memory Galaxy": "メモリ銀河",
  "%s memories · %s topics": "メモリ %s 件 · 話題 %s 個",
  "since %s": "%s から",
  "%s matches": "%s 件ヒット",
  "Topics": "話題",
  "Memories with no close neighbours drift around the edge.": "近い話題のないメモリは銀河の外側を漂います。",
  "stray stars": "はぐれ星",
  "Back to the whole sky": "全体表示に戻る",
  "Full screen": "全画面",
  "Exit full screen": "全画面を終了",
  "core": "コア",
  "recently recalled": "最近思い出した",
  "Remembered %s": "記憶した日時: %s",
  "Last recalled %s": "最後に思い出した日時: %s",
  "Connected memories": "つながりのあるメモリ",
  "Pause": "一時停止",
  "Replay": "リプレイ",
  "Replay how these memories formed, oldest first": "メモリが生まれた順に、古いものから再生",
  "Scrub through time": "時間をさかのぼる",
  // Recordings (audio studio)
  "Recordings": "録音",
  "Recording studio": "録音スタジオ",
  "Write or pick a script and render it with any xAI voice: voice notes, meditations, breathing exercises, sleep stories and hypnosis-style sessions. Directive lines in braces add timed silence, breathing, ambient sound and effects. Companions write the same kind of script when they send you a voice message in chat.":
    "台本を書くか選んで、好きな xAI ボイスで音声にします。ボイスメッセージ、瞑想、呼吸法、睡眠ストーリー、催眠風セッションなど。波かっこの指示行で、時間どおりの無音、呼吸ガイド、環境音、エフェクトを加えられます。コンパニオンがチャットでボイスメッセージを送るときも、同じ形式の台本を書きます。",
  "Could not load the recordings": "録音を読み込めませんでした",
  "New script": "新しい台本",
  "My scripts": "マイ台本",
  "None yet. Open an example and choose 'Save as my script' to make it yours.":
    "まだありません。サンプルを開いて「マイ台本として保存」を選ぶと、自分用に編集できます。",
  "Voice notes": "ボイスメッセージ",
  "Breathing": "呼吸法",
  "Meditation": "瞑想",
  "Sleep": "睡眠",
  "Hypnosis-style": "催眠風",
  "ASMR": "ASMR",
  "Effects tour": "エフェクト紹介",
  "Built-in example: edit freely, then save it as your own script to keep the changes.":
    "組み込みのサンプルです。自由に編集でき、変更を残すにはマイ台本として保存してください。",
  "e.g. 'Sunday wind-down'": "例: 「日曜の夜のリラックス」",
  "The speaker for the script. {voice …} lines inside the script can switch voices part-way, and {dual …} picks the second voice.":
    "台本の話し手です。台本内の {voice …} 行で途中から声を切り替えられ、{dual …} で2人目の声を選べます。",
  "xAI voices": "xAI ボイス",
  "Your custom voices": "カスタムボイス",
  "female": "女性",
  "male": "男性",
  "Starting speech speed (0.7–1.5). {pace …} lines in the script override it from that point on.":
    "最初の話す速さ（0.7〜1.5）。台本内の {pace …} 行があると、そこから先はその値になります。",
  "Base pace": "基本の速さ",
  "Script": "台本",
  "Full guide: how scripts work, every speech tag and directive": "完全ガイド: 台本の仕組み、全スピーチタグと指示行",
  "How a script works": "台本の仕組み",
  "Speech tags": "スピーチタグ",
  "Used inside spoken lines. This is xAI's complete list.": "読み上げる行の中で使います。xAI の全タグ一覧です。",
  "Inline: placed where the sound happens": "インライン: 音を入れたい位置に置く",
  "Wrapping: around whole phrases": "囲み: フレーズ全体を囲む",
  "Directives": "指示行",
  "Values (UPPERCASE words in a directive are values you fill in)": "値（指示行の大文字の語は、自分で入れる値です）",
  "required": "必須",
  "optional": "任意",
  "Writing rules": "書き方のルール",
  "Your sounds": "マイサウンド",
  "App sounds": "アプリのサウンド",
  "The sounds that come with the app. They can't be edited or deleted; add your own under Your sounds. The ocean, rain, noise and drone beds and the chime are generated by the studio as it renders, so they have no file to play here.":
    "アプリに内蔵のサウンドです。編集や削除はできません。自分の音は「マイサウンド」に追加してください。海、雨、ノイズ、ドローンのベッドとチャイムは、スタジオが音声を作るときにその場で生成されるため、ここで再生できるファイルはありません。",
  "Call sound effects": "通話用効果音",
  "The soundboard companions play on voice calls (Sound effects, switched on per companion). Each avatar chooses which of these it gets in the avatar editor's Sound effects section. To replace one, add a call sound effect with the same name under Your sounds.":
    "コンパニオンがボイス通話で鳴らすサウンドボードです（コンパニオンごとにオンにする「効果音」）。どれを使うかは、アバターエディターの「効果音」でアバターごとに選べます。置き換えるには、「マイサウンド」に同じ名前の通話用効果音を追加してください。",
  "Recording beds": "録音用ベッド",
  "Looping backgrounds for scripts and voice messages.": "台本やボイスメッセージで使う、ループする背景音です。",
  "Recording music": "録音用の音楽",
  "Looping music for scripts and voice messages, which also sits in the music library companions play background music from in calls.":
    "台本やボイスメッセージで使うループ音楽です。コンパニオンが通話中に BGM を選ぶ音楽ライブラリにも入っています。",
  "Companion background music": "コンパニオンの BGM",
  "The background music the built-in avatars bring to calls.": "内蔵アバターが通話で流せる BGM です。",
  "Replaced by yours": "自分の音で置き換え済み",
  "A call sound effect of yours has this name, so companions play yours instead.":
    "同じ名前の通話用効果音を追加しているため、コンパニオンはそちらを鳴らします。",
  "Delete": "削除",
  "Description": "説明",
  "Add a sound": "サウンドを追加",
  "Add sound": "追加",
  "Uploading…": "アップロード中…",
  "Add from a link": "リンクから追加",
  "Link": "リンク",
  "Downloading…": "ダウンロード中…",
  "A YouTube link, a page on another video or music site, or a direct link to an audio file. The first 30 minutes are used.":
    "YouTube のリンク、その他の動画・音楽サイトのページ、または音声ファイルへの直接リンク。最初の30分が使われます。",
  "No sounds yet.": "まだサウンドがありません。",
  "File": "ファイル",
  "Kind": "種類",
  "Bed loop": "ベッド（ループ）",
  "Music": "音楽",
  "Sound effect": "効果音",
  "Default level (dB)": "デフォルト音量（dB）",
  "Credit / licence": "クレジット／ライセンス",
  "What scripts call it: lowercase letters, digits and hyphens.": "台本から呼ぶ名前です。小文字の英字・数字・ハイフンが使えます。",
  "Call sound effect": "通話用効果音",
  "Which directive plays it: a looping bed, a looping music layer that can play alongside a bed, or a one-shot effect. A call sound effect is different: it is for voice calls only (the companion's soundboard, play_sound_effect) and never shows up in scripts or voice messages.":
    "どの指示行で鳴らすか。ループするベッド、ベッドと同時に流せるループ音楽、1回だけ鳴る効果音から選びます。「通話用効果音」は別枠で、ボイス通話専用です（コンパニオンのサウンドボード、play_sound_effect）。台本やボイスメッセージには出てきません。",
  "Call sound effects are kept apart: they join the soundboard companions play on voice calls (Sound effects, switched on per companion) and are left out of scripts and voice messages, just as the three script kinds are left out of calls. Add one here and every avatar that uses the sound effect library gets it; the ones that come with the app are under App sounds.":
    "通話用効果音は別扱いです。コンパニオンがボイス通話で鳴らすサウンドボード（コンパニオンごとにオンにする「効果音」）に加わり、台本やボイスメッセージには出ません。同じように、台本用の3種類は通話には出ません。ここに追加すると、効果音ライブラリを使うすべてのアバターで使えるようになります。アプリに内蔵のものは「アプリのサウンド」にあります。",
  "Default loudness change in dB, from -24 to 12. A script's own level adds to it.":
    "デフォルトの音量変化（dB、-24〜12）。台本で指定した音量はこれに加算されます。",
  "Companions read this to decide when to use the sound, so say what it sounds like and what it suits.":
    "コンパニオンはこの説明を読んで使いどころを判断します。どんな音で、何に合うかを書いてください。",
  "e.g. 'slow, warm synth pad, dreamy; good under an induction'": "例: 「ゆっくりした温かいシンセパッド、夢見心地。導入部の下に」",
  "For your own records: who made it, where it came from, its licence.": "自分用の記録です。作者、入手先、ライセンスなど。",
  "e.g. 'Kevin MacLeod, CC BY 4.0, incompetech.com'": "例: 「Kevin MacLeod, CC BY 4.0, incompetech.com」",
  "Upload your own beds, music and sound effects (WAV, FLAC, OGG or MP3). Scripts call them by name, and companions see each one with your description in their guide, so they can use it in voice messages. Only upload audio you have the rights to use.":
    "自分のベッド音、音楽、効果音をアップロードできます（WAV・FLAC・OGG・MP3）。台本から名前で呼び出せ、コンパニオンのガイドにも説明つきで表示されるので、ボイスメッセージで使ってもらえます。使用する権利のある音声だけをアップロードしてください。",
  "Beds and music loop under the voice until changed: a new {bed NAME} or {music NAME} crossfades to it, and {bed off} or {music off} stops it (add fade=10s for a slower fade). A sound effect plays once, and by default the script waits for it to finish so it is heard on its own. Add a length to cut it short ({sound thunder 5s}), or add under to play it beneath the next lines without waiting ({sound rain under}).":
    "ベッドと音楽は、変更されるまで声の下でループします。新しい {bed NAME} や {music NAME} でクロスフェードして切り替わり、{bed off} や {music off} で止まります（fade=10s を付けるとゆっくりフェードします）。効果音は1回だけ鳴り、デフォルトでは台本がその終わりを待つので、単独で聞こえます。長さを付けると途中で止まり（{sound thunder 5s}）、under を付けると待たずに次の行の下で鳴ります（{sound rain under}）。",
  "Could not save the sound": "サウンドを保存できませんでした",
  "Could not save the setting": "設定を保存できませんでした",
  // ── Background music in calls ─────────────────────────────────────────
  "Background music": "BGM",
  "Music under the call, dipping whenever someone speaks. It stops when the call ends.":
    "通話中に流れる音楽です。誰かが話すと音量が下がり、通話が終わると止まります。",
  "Playlists, then your avatar's own tracks, then the music library (History → Recordings → Your sounds, music kind).":
    "プレイリスト、アバター専用の曲、音楽ライブラリ（履歴 → 録音 → Your sounds の音楽）の順に並びます。",
  "Playlists": "プレイリスト",
  "Tracks": "曲",
  "All my tracks": "専用曲すべて",
  "the call start": "通話の開始",
  "Start music when a call starts": "通話の開始時に音楽を流す",
  "Calls open with music: the background's track or playlist if it names one, otherwise the avatar's default playlist (or its own tracks). Applies to every companion.":
    "通話の開始時に音楽を流します。背景に曲やプレイリストが設定されていればそれを、なければアバターのデフォルトのプレイリスト（または専用曲）を流します。すべてのコンパニオンに適用されます。",
  "Tracks played in turn, with a crossfade between them. The default playlist is what calls open with when \"Start music when a call starts\" is on (♪ panel); without one, the avatar's own tracks play in turn.":
    "曲を順番に、クロスフェードでつないで流します。「通話の開始時に音楽を流す」（♪ パネル）がオンのとき、通話はデフォルトのプレイリストで始まります。デフォルトがなければ、アバターの専用曲を順番に流します。",
  "e.g. Quiet evening": "例: 静かな夜",
  "Default playlist": "デフォルトのプレイリスト",
  "Tracks (played in the order you tick them)": "曲（チェックした順に再生）",
  "Add music above first.": "先に上で音楽を追加してください。",
  "Music playlists": "音楽プレイリスト",
  "New playlist": "新しいプレイリスト",
  "Library tracks played in turn as background music in calls, for every companion whose avatar uses the music library. Only sounds of the Music kind (and the built-in music) can go in.":
    "ライブラリの曲を、通話中の BGM として順番に流します。音楽ライブラリを使うアバターのすべてのコンパニオンが使えます。追加できるのは種類が「音楽」のサウンド（と内蔵の音楽）だけです。",
  "e.g. Rainy day": "例: 雨の日",
  "No playlists yet.": "まだプレイリストがありません。",
  "Delete the playlist '%s'? The tracks stay in your sounds.": "プレイリスト「%s」を削除しますか？ 曲はサウンドに残ります。",
  "Could not save the playlist": "プレイリストを保存できませんでした",
  "This device lets music start only after a tap: tap anywhere and it begins.":
    "この端末では、タップした後でないと音楽を再生できません。どこかをタップすると始まります。",
  "Choose music…": "音楽を選ぶ…",
  "No music yet": "まだ音楽がありません",
  "This avatar": "このアバター",
  "Music library": "音楽ライブラリ",
  "Play": "再生",
  "Volume": "音量",
  "Volume: 50 is the usual background level": "音量: 50 が通常の BGM の大きさです",
  "started by %s": "%s が再生",
  "you": "あなた",
  "this background": "この背景",
  "Or paste a YouTube or music link…": "または YouTube や音楽のリンクを貼り付け…",
  "Download it (the first 30 minutes) and play it": "ダウンロードして（最初の30分）再生します",
  "Background music started whenever this background is switched to in a call (or the call opens on it). Leave blank to keep whatever is playing.":
    "通話中にこの背景へ切り替えたとき（またはこの背景で通話が始まったとき）に流れる BGM。空欄なら今の音楽をそのまま流します。",
  "Use the whole music library too": "音楽ライブラリ全体も使う",
  "On: in calls this avatar can play every track in the music library (History → Recordings → Your sounds, music kind, plus the built-in music) as well as its own tracks below. Off: the companion picks only from its own; you can still play anything from the ♪ panel.":
    "オン: 通話中、このアバターは下の専用曲に加えて、音楽ライブラリ（履歴 → 録音 → Your sounds の音楽と内蔵の音楽）のすべての曲を流せます。オフ: コンパニオンは専用曲からのみ選びます。♪ パネルからは、あなたがどの曲でも流せます。",
  "When this is on, music from links (pasted here or found by a companion) and sounds companions download for voice messages are saved to your music library (History → Recordings → Your sounds) with a credit to their source, so you can pick them again. When off, each download is used once and then deleted. The same setting as in Recordings.":
    "オンにすると、リンクからの音楽（ここに貼り付けたもの、またはコンパニオンが見つけたもの）と、コンパニオンがボイスメッセージ用にダウンロードしたサウンドが、入手元のクレジットつきで音楽ライブラリ（履歴 → 録音 → Your sounds）に保存され、あとで選び直せます。オフにすると、ダウンロードは一度使われてから削除されます。録音タブと同じ設定です。",
  "e.g. Tavern jig": "例: 酒場のジグ",
  "Audio file": "音声ファイル",
  "Companions read this to pick the right track for the moment.": "コンパニオンはこれを読んで、その場に合う曲を選びます。",
  "e.g. 'cheerful fiddle jig, upbeat; for lively evenings'": "例: 「陽気なフィドルのジグ、アップテンポ。にぎやかな夜に」",
  "Sound effects (play_sound_effect)": "効果音（play_sound_effect）",
  "Gives the companion a soundboard for voice calls (play_sound_effect): a drum roll before a reveal, a rimshot after a joke, a crowd laughing, a honk, a bonk. They play a sound when the moment suits it, timed to land after the line it belongs to. They choose from their avatar's sound effects and, unless the avatar turns it off, the sound effect library: the built-in effects plus your own (History → Recordings → Your sounds, Call sound effect kind). Each effect's description tells them when to use it, and the avatar editor chooses which library effects an avatar gets.":
    "ボイス通話でコンパニオンが効果音を鳴らせるようにします（play_sound_effect）。発表前のドラムロール、ジョークのあとのリムショット、観客の笑い声、クラクション、ボンクなど。その場に合うときに、対応するセリフの直後に鳴るようタイミングを合わせて再生します。効果音はアバターの専用効果音と、アバターでオフにしていなければ効果音ライブラリ（内蔵の効果音と、履歴 → 録音 → マイサウンドの「通話用効果音」）から選びます。いつ使うかは各効果音の説明で伝わります。アバターがライブラリのどの効果音を使うかは、アバターエディターで選べます。",
  "Sound effects": "効果音",
  "The companion's soundboard in calls, when Sound effects is switched on for them (Companions → Tools). Add effects of this avatar's own here, or give a library effect a description that suits this character: an effect here replaces the library's effect of the same name.":
    "通話中にコンパニオンが鳴らせる効果音です（コンパニオン → ツールで「効果音」をオンにした場合）。このアバター専用の効果音を追加したり、ライブラリの効果音にこのキャラクターに合った説明をつけたりできます。ここにある効果音は、ライブラリの同名の効果音より優先されます。",
  "On: in calls this avatar can play the sound effect library (the built-in effects, plus the ones you add in History → Recordings → Your sounds with the Call sound effect kind) as well as its own effects below; untick single effects in the list underneath. Off: the companion picks only from its own.":
    "オン: 通話中、このアバターは下の専用効果音に加えて、効果音ライブラリ（内蔵の効果音と、履歴 → 録音 → マイサウンドに「通話用効果音」として追加したもの）を鳴らせます。下のリストで効果音を個別に外せます。オフ: コンパニオンは専用効果音からのみ選びます。",
  "Use the whole sound effect library too": "効果音ライブラリ全体も使う",
  "What the companion calls it in the tool.": "コンパニオンがツールで指定する名前です。",
  "e.g. ship-bell": "例: ship-bell",
  "Companions read this to pick the right sound for the moment: say what it sounds like, then when to use it.":
    "コンパニオンはこれを読んで、その場に合う効果音を選びます。どんな音か、続けていつ使うかを書いてください。",
  "e.g. 'a ship's bell rung twice; when a decision is final or a round ends'":
    "例: 「船の鐘を2回鳴らす音。決定が確定したときや、ラウンドの終わりに」",
  "Library effects: %s of %s on (open to choose)": "ライブラリの効果音: %s / %s がオン（開いて選択）",
  "Untick a library effect to keep it from this avatar. New effects added to the library start ticked.":
    "チェックを外すと、その効果音はこのアバターでは使われません。ライブラリに新しく追加した効果音は、最初からチェックが入っています。",
  "Replaced by this avatar's own effect of the same name": "このアバター専用の同名の効果音が優先されます",
  "Offered to this avatar's companion": "このアバターのコンパニオンが使えます",
  "Could not play the sound": "効果音を再生できませんでした",
  "Background music (play_background_music)": "BGM（play_background_music）",
  "Lets the companion play music quietly under a voice call (play_background_music): put on a track when you ask, or when the moment suits it, change it, turn it up or down, or stop it. The music dips whenever someone speaks and stops when the call ends. They choose from their avatar's tracks and, unless the avatar turns it off, the music library (History → Recordings → Your sounds). You can also pick music yourself from the ♪ panel.":
    "ボイス通話中に、コンパニオンが BGM を小さく流せるようにします（play_background_music）。頼まれたときやその場に合うときに曲をかけ、変えたり、音量を上げ下げしたり、止めたりします。誰かが話すと音量が下がり、通話が終わると止まります。曲はアバターの専用曲と、アバターでオフにしていなければ音楽ライブラリ（履歴 → 録音 → Your sounds）から選びます。♪ パネルから自分で選ぶこともできます。",
  "Background music: from the web": "BGM: Web から",
  "Lets background music (affects play_background_music) come from links the companion finds, for example with web search: a YouTube video, another video or music site, or an audio file. The first 30 minutes are used. Turn it off to keep a companion to the tracks you have given them. Requires Background music.":
    "BGM に、コンパニオンが見つけたリンク（Web 検索など）を使えるようにします（play_background_music に影響）。YouTube の動画、その他の動画・音楽サイト、音声ファイルに対応し、最初の30分が使われます。オフにすると、あなたが用意した曲だけを使います。BGM が必要です。",
  "Keep sounds companions download":"コンパニオンがダウンロードしたサウンドを残す",
  "Companions can download music and sounds from the web (YouTube and other links) for a voice message. When this is on, those downloads are saved here with a credit to their source, and later recordings can reuse them. When off, each download is used for that one recording and then deleted.":
    "コンパニオンはボイスメッセージ用に、Web（YouTube などのリンク）から音楽やサウンドをダウンロードできます。オンにすると、ダウンロードしたものが入手元のクレジットつきでここに保存され、以降の録音でも再利用できます。オフにすると、その録音にだけ使われてから削除されます。",
  "Delete the sound '%s'? Scripts that use it will render without it, with a warning.":
    "サウンド「%s」を削除しますか？これを使う台本は、警告つきでこのサウンドなしで生成されます。",
  "Renaming breaks scripts that call the old name; they render without it, with a warning.":
    "名前を変えると、古い名前を呼ぶ台本ではこのサウンドが鳴らなくなります（警告が出ます）。",
  "(no description)": "（説明なし）",
  "None uploaded yet. Add some under Your sounds below; they appear here and in the companions' guide.":
    "まだアップロードされていません。下の「マイサウンド」で追加すると、こことコンパニオンのガイドに表示されます。",
  "All categories (%s)": "すべてのカテゴリー（%s）",
  "All companions (%s)": "すべてのコンパニオン（%s）",
  "Search names, voices, companions, script text…": "名前・ボイス・コンパニオン・台本の本文を検索…",
  "%s of %s recordings": "%s / %s 件の録音",
  "No recordings match.": "一致する録音はありません。",
  "How sounds play in a script": "台本でのサウンドの鳴り方",
  "Search names, descriptions, credits…": "名前・説明・クレジットを検索…",
  "All kinds (%s)": "すべての種類（%s）",
  "%s of %s sounds": "%s / %s 件のサウンド",
  "No sounds match.": "一致するサウンドはありません。",
  "Studio recordings": "スタジオの録音",
  "From companions": "コンパニオンから",
  "Custom": "カスタム",
  "Default": "デフォルト",
  "Override": "上書き",
  "Save rules": "ルールを保存",
  "Could not save the rules": "ルールを保存できませんでした",
  "Replace your writing rules with the defaults?": "書き方のルールをデフォルトに戻しますか？",
  "Companions follow these rules whenever they write a recording. Override them with your own style of rules; Reset to default brings back the built-in ones.":
    "コンパニオンは録音の台本を書くとき、このルールに従います。自分のスタイルのルールで上書きでき、「デフォルトにリセット」で組み込みのルールに戻せます。",
  "Pick a fully supported language from the list, or type any other language code (e.g. nl for Dutch): other languages work too, with varying accuracy.":
    "一覧から完全対応の言語を選ぶか、ほかの言語コードを入力してください（例: オランダ語は nl）。一覧にない言語も使えますが、精度はまちまちです。",
  "Auto-detect": "自動検出",
  "English": "英語",
  "Arabic (Egypt)": "アラビア語（エジプト）",
  "Arabic (Saudi Arabia)": "アラビア語（サウジアラビア）",
  "Arabic (United Arab Emirates)": "アラビア語（アラブ首長国連邦）",
  "Bengali": "ベンガル語",
  "Chinese (Simplified)": "中国語（簡体字）",
  "French": "フランス語",
  "German": "ドイツ語",
  "Hindi": "ヒンディー語",
  "Indonesian": "インドネシア語",
  "Italian": "イタリア語",
  "Japanese": "日本語",
  "Korean": "韓国語",
  "Portuguese (Brazil)": "ポルトガル語（ブラジル）",
  "Portuguese (Portugal)": "ポルトガル語（ポルトガル）",
  "Russian": "ロシア語",
  "Spanish (Mexico)": "スペイン語（メキシコ）",
  "Spanish (Spain)": "スペイン語（スペイン）",
  "Turkish": "トルコ語",
  "Vietnamese": "ベトナム語",
  "Examples": "例",
  "A voice note: short pieces need no directives.": "ボイスメモ: 短いものに指示行は要りません。",
  "A six-minute hypnosis-style session: arrival with music over a bed, breathing, a chime-marked crossfade into the trance bed, countdown with reverb and layered voices, a dual-induction deepener, suggestions with underlay, a close sweeping whisper and one echoed key phrase, crossfade to wake-up music, count-up.":
    "6分の催眠風セッション: ベッドに音楽を重ねた導入、呼吸、チャイムを合図にトランス用ベッドへクロスフェード、リバーブと重ね声のカウントダウン、デュアル誘導による深化、アンダーレイつきの暗示、耳元を巡るささやき、要となる一言のエコー、目覚めの音楽へクロスフェード、カウントアップ。",
  "Open this example in the editor": "この例をエディターで開く",
  "Guide example": "ガイドの例",
  "Category": "カテゴリー",
  "Where the script is filed in the library when you save it: one of the built-in sections, one of your own, or a new one.":
    "保存したときにライブラリのどこに入れるか。組み込みのセクション、自分で作ったもの、または新しいカテゴリーを選べます。",
  "New category…": "新しいカテゴリー…",
  "New category name": "新しいカテゴリー名",
  "Back to the list": "一覧に戻る",
  "Name the new category first.": "先に新しいカテゴリーの名前を付けてください。",
  "Your script": "あなたの台本",
  "Rendering… %ss": "生成中… %s 秒",
  "Generate": "生成",
  "Keep this script in 'My scripts' to edit and reuse it": "この台本をマイ台本に保存して、編集・再利用できるようにします",
  "Save as my script": "マイ台本として保存",
  "xAI bills text-to-speech at $15 per million characters. Layered and dual lines are spoken more than once, so they cost a little more.":
    "xAI の音声合成は100万文字あたり $15 で課金されます。layered と dual の行は複数回読み上げるため、少し多めにかかります。",
  "%s speech characters · about $%s": "読み上げ %s 文字 · 約 $%s",
  "Long pieces take a minute or more: the speech is voiced in parallel, then mixed.":
    "長い作品は1分以上かかります。読み上げを並行して生成してからミックスします。",
  "Nothing recorded yet. Generate one above, or ask a companion for a voice message in chat.":
    "まだ録音がありません。上で生成するか、チャットでコンパニオンにボイスメッセージを頼んでみてください。",
  "from %s": "%s から",
  "a companion": "コンパニオン",
  "Open the script in the editor": "台本をエディターで開く",
  "Download the mp3": "mp3 をダウンロード",
  "Give the script a name first.": "先に台本の名前を付けてください。",
  "Could not save the script": "台本を保存できませんでした",
  "Delete the script '%s'? Recordings made from it are kept.": "台本「%s」を削除しますか？この台本から作った録音は残ります。",
  "Delete the recording '%s'? The audio file is removed too.": "録音「%s」を削除しますか？音声ファイルも削除されます。",
  "Discard the unsaved changes to this script?": "この台本の未保存の変更を破棄しますか？",
  "Untitled recording": "無題の録音",
  "Rendering failed": "生成に失敗しました",
  "Voice message": "ボイスメッセージ",
  "Voice messages (create_voicemail)": "ボイスメッセージ（create_voicemail）",
  "Lets the companion record audio messages in its own voice during text chat (create_voicemail): teasing voice notes, good-morning messages, bedtime stories, guided meditations and breathing exercises, with timed silences, ambient sound and effects. The recording plays inline in the chat and is also listed under History → Recordings. Text sessions only. Billed by xAI as text-to-speech, about a cent per minute of speech.":
    "テキストチャット中に、コンパニオンが自分の声で音声メッセージを録音できるようにします（create_voicemail）。からかい半分のボイスメモ、おはようメッセージ、寝る前のお話、誘導瞑想、呼吸法など。時間どおりの無音、環境音、エフェクトも使えます。録音はチャット内で再生でき、履歴 → 録音 にも一覧表示されます。テキストセッションのみ。xAI の音声合成として課金され、読み上げ1分あたり約1セントです。",
  "Voice messages: music from the web": "ボイスメッセージ: Web から音楽",
  "Lets voice messages (affects create_voicemail) download music and sounds from links the companion finds, for example with web search: a YouTube video, another video or music site, or an audio file. Think of a workout beat under a running session, or a piece you ask for by name. Turn it off to keep recordings to the built-in sounds and your own library (History → Recordings → Your sounds). Requires Voice messages.":
    "ボイスメッセージ用に、コンパニオンが見つけたリンク（Web 検索など）から音楽やサウンドをダウンロードできるようにします（create_voicemail に影響）。YouTube の動画、その他の動画・音楽サイト、音声ファイルに対応します。ランニング用セッションの下に流すワークアウト曲や、名前を挙げてリクエストした曲などに。オフにすると、録音には内蔵サウンドと自分のライブラリ（履歴 → 録音 → Your sounds）だけが使われます。ボイスメッセージが必要です。",

  // ── Settings: connection / models ─────────────────────────────────────
  "Could not load settings": "設定を読み込めませんでした",
  "Could not load companions": "コンパニオンを読み込めませんでした",
  "Settings saved.": "設定を保存しました。",
  "xAI connection": "xAI 接続",
  "Restore suggested models": "推奨モデルに戻す",
  "Fill every model field with the ids this version of Rexclaw ships with and is tested against. Save to apply.": "このバージョンの Rexclaw に同梱され、動作確認済みのモデル ID をすべてのモデル欄に入れます。保存すると反映されます。",
  "See all models": "すべてのモデルを見る",
  "List every model your xAI key can reach, by kind. For reference — not every model suits every field.": "xAI キーで利用できるモデルを種類別に一覧表示します。参考用です — すべてのモデルがすべての欄に適しているわけではありません。",
  "Could not load the suggested models.": "推奨モデルを読み込めませんでした。",
  "Could not load models.": "モデルを読み込めませんでした。",
  "Available models": "利用可能なモデル",
  "Every model your key can reach, grouped by kind. Type the id you want into the matching field above — not every model suits every field (e.g. coding or reasoning-only models won't work as the text model).": "キーで利用できるすべてのモデルを種類別に表示しています。使いたい ID を上の該当する欄に入力してください。すべてのモデルがすべての欄に適しているわけではありません（例：コーディング専用や推論専用モデルはテキストモデルとして動作しません）。",
  "Voice models": "音声モデル",
  "Text models": "テキストモデル",
  "Image models": "画像モデル",
  "Video models": "動画モデル",
  "None returned for your key.": "このキーでは返されませんでした。",
  "alias": "エイリアス",
  "Close": "閉じる",
  "API key": "API キー",
  "saved": "保存済み",
  "•••••••• (leave blank to keep current key)": "••••••••（空欄のままなら現在のキーを維持）",
  "Voice model": "音声モデル",
  "Grok subscription": "Grok サブスクリプション",
  "Sign in with Grok": "Grok でサインイン",
  "Signed in": "サインイン済み",
  "Signed in as": "サインイン中：",
  "Show account": "アカウントを表示",
  "Hide account": "アカウントを隠す",
  "Refresh usage": "利用状況を更新",
  "Sign out": "サインアウト",
  "%s of this week's allowance used": "今週の利用枠を %s 使用",
  "%s of this month's allowance used": "今月の利用枠を %s 使用",
  "%s of the allowance used": "利用枠を %s 使用",
  "resets %s": "%s にリセット",
  "%s extra usage credits": "追加利用クレジット %s",
  "auto top-up %s of %s": "自動チャージ %s / %s",
  "Could not start the sign-in": "サインインを開始できませんでした",
  "Something went wrong": "問題が発生しました",
  "Approve the sign-in in your browser. If it asks for a code, enter": "ブラウザでサインインを承認してください。コードを求められたら次を入力：",
  "Waiting for approval…": "承認を待っています…",
  "Open the page again": "ページをもう一度開く",
  "Using your API key until you try again.": "再試行するまで API キーを使用します。",
  "Save an API key above to keep working until then.": "それまで使い続けるには、上に API キーを保存してください。",
  "Try again": "再試行",
  "Use a SuperGrok or X Premium subscription instead of paying per use: calls come out of its weekly allowance, which Grok chat shares. xAI decides which accounts and features it covers. While signed in it replaces the API key. If the allowance runs out or xAI refuses the subscription, calls switch to the API key (billed per use) when one is saved, until you press Try again. Custom voices from the xAI console only work on the API key, so sign out here to use them.":"従量課金の代わりに SuperGrok または X Premium のサブスクリプションを使います。利用分は Grok チャットと共有の週ごとの利用枠から差し引かれます。対象となるアカウントや機能は xAI が決めます。サインイン中は API キーの代わりに使われます。利用枠を使い切ったり xAI がサブスクリプションを拒否したりした場合は、API キーが保存されていれば「再試行」を押すまで API キー（従量課金）に切り替わります。xAI コンソールのカスタムボイスは API キーでのみ使えるため、使う場合はここでサインアウトしてください。",

  // ── Settings → Models & providers ─────────────────────────────────────
  "Models & providers": "モデルとプロバイダー",
  "Voice setups": "音声セットアップ",
  "Where your companions' AI runs. Built in is Grok Realtime: one xAI model that hears and speaks, on your xAI key. Add connections to other providers (OpenAI, Claude, Gemini, ElevenLabs, Fish Audio) or to models on this computer, then build voice setups from them. A setup runs its calls on a speech-to-speech model (OpenAI Realtime), or as three engines you choose separately - speech to text, a text model as the brain, and a voice. Its brain can also run the companion's text chat, summaries and tasks. Each companion picks its setup (and its own voice) in the Companions tab; every call feature works on all of them.":
    "コンパニオンの AI をどこで動かすか。組み込みは Grok Realtime で、1 つの xAI モデルが聞き取りと発話を担います（xAI キーを使用）。ほかのプロバイダー（OpenAI、Claude、Gemini、ElevenLabs、Fish Audio）やこのコンピューター上のモデルへの接続を追加し、それらから音声セットアップを作ります。セットアップは通話を音声対音声モデル（OpenAI Realtime）で動かすか、個別に選ぶ 3 つのエンジン（音声認識、頭脳となるテキストモデル、音声合成）で動かします。その頭脳は、コンパニオンのテキストチャット、要約、タスクも担えます。各コンパニオンはコンパニオンタブでセットアップ（と自分の声）を選びます。通話の機能はどれでもすべて使えます。",
  "Default for companions": "コンパニオンの既定",
  "Grok Realtime": "Grok リアルタイム",
  "Connections": "接続",
  "Where engines live: a server on this computer or a service, entered once and shared by every setup.":
    "エンジンの置き場所：このコンピューター上のサーバーやサービス。一度入力すれば、すべてのセットアップで共有されます。",
  "Built in - uses the xAI API key above.": "組み込み — 上の xAI API キーを使います。",
  "Other: %s": "その他：%s",
  "OpenAI-compatible server": "OpenAI 互換サーバー",
  "Built in - xAI's speech-to-speech voice model (Voice model above). The most natural timing; billed per connected minute (about $0.08).":
    "組み込み — xAI の音声対音声モデル（上の「音声モデル」）。最も自然な間合い。接続時間 1 分ごとの課金（約 $0.08）。",
  "Add voice setup": "音声セットアップを追加",
  "New voice setup": "新しい音声セットアップ",
  "xAI": "xAI",
  "Speech to text": "音声認識",
  "Brain": "頭脳",
  "%s decides where your turn ends itself.": "%s が発話の終わりを自分で判定します。",
  "Start replying early": "早めに返答を始める",
  "When your turn sounds finished, the brain starts on your live words while the final transcript is made, and the reply is dropped if the final words differ. Saves the transcriber's finishing time on each reply, for an occasional extra brain request. Needs live words (a streaming engine, or live words on). LiveKit Agents default: on.":
    "話し終えたと判断した時点で、最終的な文字起こしを待たずにライブの文字起こしで頭脳が返答を始めます。最終的な言葉が違えば、その返答は破棄されます。返答のたびに文字起こしの確定時間を節約できる代わりに、ときどき頭脳へのリクエストが一回増えます。ライブの文字起こし（ストリーミング対応エンジン、またはライブ表示をオン）が必要です。LiveKit Agents の既定値: オン。",
  "Smart Turn ends your turn as soon as you sound finished; %s's own end-of-turn detection is the backstop.":
    "言い終えたと Smart Turn が判断した時点でターンを終えます。%s 自身の発話終了判定は予備です。",
  "Turns end when the voice detector hears a pause and Smart Turn judges the thought finished.":
    "音声検出が間を聞き取り、Smart Turn が話し終えたと判断した時点で発話を区切ります。",
  "Turns end after a set silence (see Turn taking below).": "一定の無音で発話を区切ります（下の「ターンの取り方」を参照）。",
  "X search is Grok's own, so companions don't have it with this brain. Web search works: this app searches public search engines itself, free and without a key. MCP connections work too: this app connects to them itself.":
    "X 検索は Grok 専用のため、この頭脳ではコンパニオンは使えません。ウェブ検索は使えます。このアプリ自身が公開の検索エンジンで検索し、無料でキーも不要です。MCP 接続も使えます。このアプリ自身が接続するためです。",
  "X search is Grok's own, so companions don't have it with this brain. Web search runs at its provider.":
    "X 検索は Grok 専用のため、この頭脳ではコンパニオンは使えません。ウェブ検索はそのプロバイダー側で動きます。",
  "This voice doesn't render Grok speech tags ([laugh], <whisper>), so companions aren't taught them on calls or for voice messages. Whatever a companion writes is sent to the voice as written. If the model behind it has tags of its own, describe them in each companion's editor (Speech tags).":
    "この音声は Grok のスピーチタグ（[laugh]、<whisper>）を表現しないため、通話でもボイスメッセージでもコンパニオンにタグを教えません。コンパニオンが書いた内容は、そのまま音声に送られます。この音声のモデルに独自のタグがある場合は、各コンパニオンの編集画面（スピーチタグ）に書いてください。",
  "Offers speech to text": "音声認識に対応",
  "Offers a brain": "頭脳（チャットモデル）に対応",
  "Offers a voice": "音声合成に対応",
  "The server answers /v1/audio/transcriptions. Unticked, setups don't list it under Speech to text.":
    "このサーバーは /v1/audio/transcriptions に応答します。チェックを外すと、セットアップの「音声認識」の選択肢に出ません。",
  "The server answers /v1/chat/completions. Unticked, setups don't list it under Brain.":
    "このサーバーは /v1/chat/completions に応答します。チェックを外すと、セットアップの「頭脳」の選択肢に出ません。",
  "The server answers /v1/audio/speech. Unticked, setups don't list it under Voice.":
    "このサーバーは /v1/audio/speech に応答します。チェックを外すと、セットアップの「音声」の選択肢に出ません。",
  "xAI rates (check xAI pricing): streaming speech to text $0.20 an hour, voice $15 per million characters, grok-4.3 $1.25 / $2.50 per million tokens in / out ($0.20 cached in).":
    "xAI の料金（最新は xAI の料金表で確認）：ストリーミング音声認識 1 時間 $0.20、音声合成 100 万文字あたり $15、grok-4.3 は 100 万トークンあたり入力 $1.25 / 出力 $2.50（キャッシュ入力 $0.20）。",
  "Turn taking": "ターンの取り方",
  "Save your changes first - the test uses the saved settings.": "先に変更を保存してください。テストは保存済みの設定を使います。",
  "Runs each engine once: the brain answers, the voice speaks a line, and the transcriber hears it back.":
    "各エンジンを 1 回ずつ動かします。頭脳が返答し、音声がひと言話し、音声認識がそれを聞き取ります。",
  "The test failed.": "テストに失敗しました。",
  "first %s ms": "最初 %s ms",
  "done %s ms": "完了 %s ms",
  "voice: %s": "音声: %s",
  // Engine descriptions and fields (server/pipeline/*.py)
  "xAI (streaming)": "xAI（ストリーミング）",
  "ElevenLabs (streaming)": "ElevenLabs（ストリーミング）",
  "ElevenLabs Scribe speech recognition over a live connection, with interim words and built-in end-of-turn detection (elevenlabs.io API key).":
    "常時接続の ElevenLabs Scribe 音声認識。話している途中の文字起こしと、発話終了の判定を内蔵（elevenlabs.io の API キー）。",
  "scribe_v3_live (most accurate, predicts where your turn ends) or scribe_v2_realtime (ends turns on silence alone).":
    "scribe_v3_live（最も高精度で、発話の終わりを予測します）または scribe_v2_realtime（無音だけで区切ります）。",
  "Optional code (en, ja, ...). Empty: the language is detected.":
    "任意のコード（en、ja など）。空欄の場合は言語を自動判定します。",
  "The turn ends after this much silence even if the model thinks you are not done (192-3000). ElevenLabs' own example uses 1500 ms.":
    "モデルがまだ話し終えていないと判断しても、この長さの無音で区切ります（192〜3000）。ElevenLabs 自身の例では 1500 ms。",
  "Grok speech recognition over a live connection, with interim words and built-in end-of-turn detection. Uses your xAI key.":
    "常時接続の Grok 音声認識。話している途中の文字起こしと、発話終了の判定を内蔵。xAI キーを使用します。",
  "Model": "モデル",
  "Optional code (en, ja, ...) - turns on number and currency formatting for that language. Speech in any supported language is transcribed either way.":
    "任意のコード（en、ja など）。その言語の数字や通貨の表記整形が有効になります。対応言語ならどれでも、指定がなくても文字起こしされます。",
  "End-of-turn confidence": "発話終了の確信度",
  "xAI Smart Turn threshold (0-1): 0.5 balanced, 0.7 conservative, 0.9 very conservative (xAI docs). 0 turns it off and ends turns on silence alone.":
    "xAI Smart Turn のしきい値（0〜1）：0.5 標準、0.7 慎重、0.9 とても慎重（xAI ドキュメント）。0 で無効になり、無音だけで区切ります。",
  "Longest pause inside a turn (ms)": "発話中の最長の間（ms）",
  "The turn ends after this much silence even if Smart Turn thinks you are not done (1-5000). Pipecat uses 3000 ms.":
    "Smart Turn がまだ話し終えていないと判断しても、この長さの無音で区切ります（1〜5000）。Pipecat は 3000 ms。",
  "Silence before a turn can end (ms)": "区切るまでの無音（ms）",
  "xAI default: 400 ms.": "xAI の既定値：400 ms。",
  "OpenAI-compatible": "OpenAI 互換",
  "Local Whisper servers (speaches, faster-whisper-server), Groq or OpenAI: anything that serves /v1/audio/transcriptions.":
    "ローカルの Whisper サーバー（speaches、faster-whisper-server）、Groq、OpenAI など、/v1/audio/transcriptions に対応するもの。",
  "Server URL": "サーバー URL",
  "The URL that ends in /v1 - Ollama http://127.0.0.1:11434/v1, LM Studio http://127.0.0.1:1234/v1, speaches http://127.0.0.1:8000/v1, Kokoro-FastAPI http://127.0.0.1:8880/v1, OpenAI https://api.openai.com/v1.":
    "/v1 で終わる URL — Ollama http://127.0.0.1:11434/v1、LM Studio http://127.0.0.1:1234/v1、speaches http://127.0.0.1:8000/v1、Kokoro-FastAPI http://127.0.0.1:8880/v1、OpenAI https://api.openai.com/v1。",
  "Leave empty for a local server.": "ローカルサーバーなら空欄のままで構いません。",
  "As the server names it, e.g. whisper-large-v3-turbo on Groq, gpt-4o-mini-transcribe on OpenAI.":
    "サーバーでの名前のとおりに（例：Groq なら whisper-large-v3-turbo、OpenAI なら gpt-4o-mini-transcribe）。",
  "Optional ISO code (en, ja, ...). Leave empty to detect it.": "任意の ISO コード（en、ja など）。空欄なら自動判定します。",
  "Live words while you talk (ms, 0 = off)": "話している途中の文字起こし（ms、0 = オフ）",
  "Re-transcribes what you have said so far at this interval, for the features that follow your words as you speak. Fine on a local server; on a paid one every pass is another billed request.":
    "話している言葉を追う機能のために、ここまでの発話をこの間隔で文字起こしし直します。ローカルサーバーなら問題ありませんが、有料サービスでは 1 回ごとに課金されます。",
  "xAI Grok": "xAI Grok",
  "Grok text models through the Responses API. Uses your xAI key.": "Responses API 経由の Grok テキストモデル。xAI キーを使用します。",
  "Reasoning": "推論",
  "Thinking before speaking, for models that offer it. grok-4.3 needs None: it answers in about 0.8 s without it and about 4.5 s on its default, low (Artificial Analysis, time to first answer token).":
    "話す前に考えるかどうか（対応モデルのみ）。grok-4.3 では「なし」が必要です。推論なしで約 0.8 秒、既定の low では約 4.5 秒かかって答え始めます（Artificial Analysis、最初の回答トークンまで）。",
  "Model's default": "モデルの既定値",
  "None - fastest reply": "なし — 最速の返答",
  "Local models (Ollama, LM Studio, llama.cpp, vLLM), OpenAI, or any hosted API that speaks /v1/chat/completions.":
    "ローカルモデル（Ollama、LM Studio、llama.cpp、vLLM）、OpenAI、または /v1/chat/completions に対応するクラウド API。",
  "API": "API",
  "Automatic - Responses on OpenAI, Chat Completions elsewhere": "自動 — OpenAI では Responses、それ以外は Chat Completions",
  "Chat Completions (/chat/completions)": "Chat Completions（/chat/completions）",
  "Responses (/responses)": "Responses（/responses）",
  "OpenAI's Responses API runs web search, code interpreter and remote MCP servers for the companion, and reads attached PDFs and Office documents. Those work only on OpenAI's own API (api.openai.com); another server on Responses gets the app's own tools only.":
    "OpenAI の Responses API は、コンパニオンのためにウェブ検索・コードインタープリタ・リモート MCP サーバーを実行し、添付した PDF や Office 文書も読み取ります。これらは OpenAI 本家の API（api.openai.com）でのみ動き、Responses に対応する他のサーバーではアプリ自身のツールだけが使えます。",
  "Minimal": "最小",
  "Thinking before answering, for reasoning models (OpenAI's gpt-5 family and others). Not sent when left on the default; which values a model takes varies.":
    "推論モデル（OpenAI の gpt-5 系など）が答える前に考える量。既定値のままなら送信しません。使える値はモデルによって異なります。",
  "Anthropic (Claude)": "Anthropic（Claude）",
  "Claude models through Anthropic's Messages API, with prompt caching.":
    "Anthropic の Messages API 経由の Claude モデル（プロンプトキャッシュ付き）。",
  "Anthropic's API. Change it only for a proxy that speaks the Messages API.":
    "Anthropic の API。Messages API に対応するプロキシを使う場合だけ変更してください。",
  "A Claude API key, from platform.claude.com → API keys.": "Claude の API キー（platform.claude.com → API keys で発行）。",
  "e.g. claude-opus-5-5, claude-sonnet-5-5, or claude-haiku-4-5 for the quickest replies.":
    "例：claude-opus-5-5、claude-sonnet-5-5、最速の返答なら claude-haiku-4-5。",
  "OpenAI's API. Change it only for a proxy in front of it.":
    "OpenAI の API。前段にプロキシを置く場合だけ変更してください。",
  "An OpenAI API key, from platform.openai.com → API keys.": "OpenAI の API キー（platform.openai.com → API keys で発行）。",
  "OpenAI's models through the Responses API, with web search, code interpreter, remote MCP servers and prompt caching.":
    "Responses API 経由の OpenAI モデル（ウェブ検索、コードインタープリタ、リモート MCP サーバー、プロンプトキャッシュ付き）。",
  "gpt-6.1-sol (balanced), gpt-6-astra (most capable, 5x the price) or gpt-6-luna (fastest and cheapest).":
    "gpt-6.1-sol（バランス型）、gpt-6-astra（最も高性能、価格は 5 倍）、gpt-6-luna（最速・最安）。",
  "None - fastest (gpt-6-luna)": "なし — 最速（gpt-6-luna）",
  "Thinking before answering. Low suits conversation; gpt-6.1-sol and gpt-6-astra start at Low (a level a model doesn't take falls back to its default).":
    "答える前に考える量。会話には低が適しています。gpt-6.1-sol と gpt-6-astra は低から（モデルが受け付けないレベルはその既定値に戻ります）。",
  "OpenAI's current models all see images: ones you attach in chat reach it, and analyze_screen runs on it instead of Grok vision.":
    "OpenAI の現行モデルはすべて画像を認識できます。チャットで添付した画像が届き、analyze_screen も Grok の画像認識の代わりにこのモデルで動きます。",
  "Merged into every request, for Responses API options the app doesn't set.":
    "すべてのリクエストに追加される、アプリが設定しない Responses API のオプション。",
  "OpenAI's speech to text (gpt-transcribe, $0.0045 a minute). Uses your OpenAI API key.":
    "OpenAI の音声認識（gpt-transcribe、1 分 $0.0045）。OpenAI API キーを使用します。",
  "gpt-transcribe (OpenAI's recommended model), or whisper-1.": "gpt-transcribe（OpenAI の推奨モデル）または whisper-1。",
  "Re-transcribes what you have said so far at this interval, for the features that follow your words as you speak. Every pass is another billed request.":
    "話している言葉を追う機能のために、ここまでの発話をこの間隔で文字起こしし直します。1 回ごとに課金されます。",
  "OpenAI's voices (gpt-4o-mini-tts). Uses your OpenAI API key.": "OpenAI の声（gpt-4o-mini-tts）。OpenAI API キーを使用します。",
  "OpenAI voice (marin, cedar, coral, alloy...)": "OpenAI の声（marin、cedar、coral、alloy など）",
  "gpt-4o-mini-tts (newest), or tts-1 / tts-1-hd (fewer voices, no delivery prompt).":
    "gpt-4o-mini-tts（最新）、または tts-1 / tts-1-hd（声の数が少なく、話し方の指示は使えません）。",
  "Used for companions without a voice of their own for this setup. OpenAI recommends marin or cedar; the others are alloy, ash, ballad, coral, echo, fable, nova, onyx, sage, shimmer and verse. Hear them at openai.fm.":
    "このセットアップで自分の声を持たないコンパニオンに使います。OpenAI のおすすめは marin か cedar。ほかに alloy、ash、ballad、coral、echo、fable、nova、onyx、sage、shimmer、verse があります。openai.fm で試聴できます。",
  "Delivery": "話し方",
  "How the voice speaks - accent, emotional range, tone, pace, whispering - for gpt-4o-mini-tts. Empty = the voice as it is.":
    "声の話し方（アクセント、感情の幅、トーン、速さ、ささやき）。gpt-4o-mini-tts 用。空欄なら声そのままです。",
  "Raw PCM (starts soonest)": "Raw PCM（最も早く始まる）",
  "WAV": "WAV",
  "OpenAI's raw PCM is 24 kHz 16-bit mono, and starts playing a little sooner.":
    "OpenAI の Raw PCM は 24 kHz・16 ビット・モノラルで、少し早く再生が始まります。",
  "24000 for OpenAI.": "OpenAI は 24000。",
  // Speech-to-speech setups (server/pipeline/realtime.py)
  "OpenAI Realtime": "OpenAI Realtime",
  "OpenAI's speech-to-speech models: one model hears you and answers in its own voice, billed per token. Web search and code run through delegate_task on this setup's brain.":
    "OpenAI の音声対音声モデル。1 つのモデルがあなたの声を聞き、自分の声で答えます（トークン課金）。Web 検索とコード実行は、このセットアップのブレインで delegate_task を通して行います。",
  "gpt-realtime-2.1 (best), gpt-realtime-2.1-mini (about a third of the price), or an older gpt-realtime-1.5 / gpt-realtime.":
    "gpt-realtime-2.1（最高品質）、gpt-realtime-2.1-mini（価格は約 3 分の 1）、または旧モデルの gpt-realtime-1.5 / gpt-realtime。",
  "marin and cedar are OpenAI's best voices; also alloy, ash, ballad, coral, echo, sage, shimmer, verse. Each companion can pick its own on the Companions tab.":
    "marin と cedar が OpenAI の最高品質の声です。ほかに alloy、ash、ballad、coral、echo、sage、shimmer、verse。コンパニオンごとに「コンパニオン」タブで選べます。",
  "Thinking before answering, on gpt-realtime-2 and later. Low suits conversation; more makes replies slower.":
    "答える前の思考（gpt-realtime-2 以降）。会話には「低」が合います。上げるほど返答が遅くなります。",
  "Transcription model": "文字起こしモデル",
  "Writes down what you say for the transcript and memories (billed separately, $0.0045/min). gpt-live-transcribe is the streaming one; the companion's key terms are passed to either.":
    "あなたの発言を書き起こし、トランスクリプトと記憶に使います（別料金、$0.0045/分）。gpt-live-transcribe はストリーミング版です。コンパニオンのキーワードはどちらにも渡されます。",
  "Turn detection": "ターン検出",
  "Silence - answers after a short pause": "無音 — 短い間のあとに答える",
  "Semantic - waits until you sound finished": "意味ベース — 話し終えたと判断するまで待つ",
  "Silence answers as soon as you pause, like Grok. Semantic turn detection reads whether you have finished your thought, so a pause mid-sentence doesn't cut you off, but it waits longer before each reply (see Semantic eagerness).":
    "無音検出は Grok と同じく、間が空くとすぐに答えます。意味ベースのターン検出は考えを言い終えたかを読み取るので文の途中の間で遮られませんが、毎回の返答までの待ち時間が長くなります（「意味ベースの積極さ」を参照）。",
  "OpenAI limits realtime tokens per minute by your account's usage tier: 40,000 on tier 1, about two replies a minute here (each resends the whole conversation, ~15-20k tokens); 200,000 on tier 2. Over it, a reply waits until the limit allows it.":
    "OpenAI はアカウントの利用ティアに応じて、リアルタイムモデルの 1 分あたりのトークン数を制限します。ティア 1 は 40,000（ここでは 1 分に約 2 回の返答。返答ごとに会話全体、約 1.5〜2 万トークンを再送します）、ティア 2 は 200,000。超えると、制限が許すまで返答を待ちます。",
  "OpenAI's per-minute token limit for your account was reached, so this reply waits %s s. Each reply resends the whole conversation; OpenAI raises the limit as your account's usage tier goes up.":
    "アカウントの OpenAI の 1 分あたりトークン上限に達したため、この返答は %s 秒待ちます。返答のたびに会話全体を再送します。上限はアカウントの利用ティアが上がると引き上げられます。",
  "Voice detection threshold": "音声検出のしきい値",
  "How loud speech must be to count as you talking (0-1), with Silence turn detection. Higher ignores more background noise and the companion's own echo; lower catches quieter speech. Grok uses 0.85, OpenAI's own default is 0.5.":
    "「無音」ターン検出で、あなたが話していると判断する音量（0〜1）。高いほど周囲の雑音やコンパニオン自身の声の反響を無視し、低いほど小さな声も拾います。Grok は 0.85、OpenAI の既定値は 0.5 です。",
  "Semantic eagerness": "意味ベースの積極さ",
  "High - waits up to 2 s": "高 — 最大 2 秒待つ",
  "Medium - up to 4 s": "中 — 最大 4 秒",
  "Low - up to 8 s, lets you take your time": "低 — 最大 8 秒、ゆっくり話せる",
  "Auto (= medium)": "自動（＝中）",
  "With semantic turn detection: the longest it waits after you stop before answering.":
    "意味ベースのターン検出で、話し終えてから答えるまでに待つ最長時間。",
  "Summarise at (tokens per reply)": "要約するサイズ（1 返答あたりのトークン数）",
  "When one reply's request reaches this size, the older part of the call is summarised and the call reconnects with the summary. Every reply resends the whole conversation, so this caps what each reply costs; the 2.x models take up to 128k.":
    "1 回の返答のリクエストがこのサイズに達すると、通話の古い部分を要約し、要約付きで通話を再接続します。返答のたびに会話全体が再送されるため、1 返答あたりの費用の上限になります。2.x モデルは最大 128k まで扱えます。",
  "Noise reduction": "ノイズ除去",
  "Off (the browser already filters)": "オフ（ブラウザーが既にフィルター済み）",
  "Headset / close mic": "ヘッドセット / 近接マイク",
  "Laptop / room mic": "ノート PC / 室内マイク",
  "Calls run on": "通話の実行方式",
  "A speech-to-speech model hears you and answers in its own voice, with the most natural timing. Separate stages let you mix providers and local models.":
    "音声対音声モデルはあなたの声を聞いて自分の声で答え、最も自然なタイミングで話します。個別ステージなら、プロバイダーやローカルモデルを組み合わせられます。",
  "Separate stages: speech to text → brain → voice": "個別ステージ：音声認識 → ブレイン → 声",
  "Speech-to-speech: %s Realtime": "音声対音声：%s Realtime",
  "Speech-to-speech": "音声対音声",
  "Brain for text chat, summaries and tasks": "テキストチャット・要約・タスク用のブレイン",
  "%s Realtime (%s) · text and tasks: %s": "%s Realtime（%s）· テキストとタスク：%s",
  "%s · text and tasks: %s": "%s · テキストとタスク：%s",
  "Same as the brain for calls": "通話のブレインと同じ",
  "Brain for calls": "通話用のブレイン",
  "Calls need a brain that answers at once. Pick one here to give text chat, summaries and tasks a model of their own - one that thinks before it writes, say. Text chat uses it for companions whose Text chat brain is the voice setup's.":
    "通話にはすぐに答えるブレインが必要です。ここで選ぶと、テキストチャット・要約・タスクに専用のモデルを使えます（書く前に考えるモデルなど）。テキストチャットでは、「テキストチャットの頭脳」が音声セットアップのものになっているコンパニオンが使います。",
  "On calls, web search and code run through delegate_task on the brain above (when it is Claude or OpenAI's own API); MCP servers run at OpenAI during the call.":
    "通話中の Web 検索とコード実行は、上のブレイン（Claude または OpenAI 公式 API の場合）で delegate_task を通して行います。MCP サーバーは通話中に OpenAI 側で実行されます。",
  "OpenAI's voices don't render Grok speech tags ([laugh], <whisper>), so companions aren't taught them on calls. Voice messages use the voice above.":
    "OpenAI の声は Grok の音声タグ（[laugh]、<whisper>）を表現しないため、通話ではコンパニオンに教えません。ボイスメッセージは上の声を使います。",
  "Voice for voice messages": "ボイスメッセージ用の声",
  "OpenAI rates (check OpenAI pricing): gpt-realtime-2.1 audio $32 / $64 per million tokens in / out (about 10 tokens a second of your speech, 20 of theirs), gpt-realtime-2.1-mini $10 / $20. A call lasts up to 60 minutes, then reconnects.":
    "OpenAI の料金（OpenAI の価格表で確認してください）：gpt-realtime-2.1 の音声は入力 / 出力 100 万トークンあたり $32 / $64（あなたの発話は 1 秒約 10 トークン、相手は約 20 トークン）、gpt-realtime-2.1-mini は $10 / $20。1 回の通話は最長 60 分で、その後再接続します。",
  "The brain answers once, and OpenAI issues a call key for the speech-to-speech model (checks the key and model name).":
    "ブレインが 1 回答え、OpenAI が音声対音声モデル用の通話キーを発行します（キーとモデル名の確認）。",
  "Quick model": "クイックモデル",
  "For quick looks: analyze_screen reading your screen or camera, and delegate_task's quick checks. Empty = the main model.":
    "すばやい確認用：analyze_screen による画面やカメラの読み取りと、delegate_task のクイックチェック。空欄ならメインのモデルを使います。",
  "For quick looks: analyze_screen reading your screen or camera, and delegate_task's quick checks - a smaller, faster model on the same server. Empty = the main model.":
    "すばやい確認用：analyze_screen による画面やカメラの読み取りと、delegate_task のクイックチェック。同じサーバー上の小さく速いモデルを指定します。空欄ならメインのモデルを使います。",
  "Effort": "エフォート",
  "Low - quickest replies": "低 — 最速の返答",
  "Extra high": "最高",
  "Max": "最大",
  "How much Claude thinks before answering, and how many tokens it spends. Low suits conversation (Claude API guidance); current models think adaptively within it. Skipped for a model without the setting (Haiku 4.5).":
    "Claude が答える前にどれだけ考え、どれだけトークンを使うか。会話には低が適しています（Claude API のガイダンス）。現行モデルはその範囲で適応的に考えます。この設定のないモデル（Haiku 4.5）では送信しません。",
  "Can see images and PDFs": "画像と PDF を認識できる",
  "Images and PDFs you attach in chat reach Claude, and analyze_screen runs on it instead of Grok vision.":
    "チャットで添付した画像と PDF が Claude に届き、analyze_screen も Grok の画像認識の代わりに Claude で動きます。",
  "Merged into every request, for Messages API options the app doesn't set.":
    "すべてのリクエストに追加される、アプリが設定しない Messages API のオプション。",
  "Google Gemini": "Google Gemini",
  "Gemini models through Google's Gemini API (an AI Studio key), with Google Search.":
    "Google の Gemini API 経由の Gemini モデル（AI Studio のキーを使用、Google 検索付き）。",
  "Google Search suggestions": "Google 検索の候補",
  "Google's speech to text (gemini-3.5-transcribe, about $0.005 a minute). Uses your Gemini API key.":
    "Google の音声認識（gemini-3.5-transcribe、1 分 約 $0.005）。Gemini API キーを使用します。",
  "Optional language code (en, ja, en-US, ...). Leave empty to detect it.":
    "言語コード（en、ja、en-US など）。任意です。空欄なら自動で判別します。",
  "Gemini's voices (gemini-3.8-flash-lite-tts). Uses your Gemini API key.":
    "Gemini の声（gemini-3.8-flash-lite-tts）。Gemini API キーを使用します。",
  "Gemini voice (Kore, Puck, Sulafat... or a voice_ id)": "Gemini の声（Kore、Puck、Sulafat など、または voice_ の ID）",
  "gemini-3.8-flash-lite-tts (quickest: speaks after about a third of a second) or gemini-3.8-flash-tts (most expressive, about half a second, 1.5x the price).":
    "gemini-3.8-flash-lite-tts（最速：約 0.3 秒で話し始めます）、または gemini-3.8-flash-tts（最も表現力が高く、約 0.5 秒、価格は 1.5 倍）。",
  "Used for companions without a voice of their own for this setup. One of Google's 30 voices (Kore, Puck, Zephyr, Leda, Aoede, Sulafat, Achernar, Charon, Fenrir...), one from its voice library, or a voice you designed (voice_...). Hear them at aistudio.google.com/generate-speech.":
    "このセットアップで自分の声を持たないコンパニオンに使います。Google の 30 種類の声（Kore、Puck、Zephyr、Leda、Aoede、Sulafat、Achernar、Charon、Fenrir など）、声のライブラリのもの、または自分でデザインした声（voice_...）を指定できます。aistudio.google.com/generate-speech で試聴できます。",
  "How the voice speaks every line - tone, pace, accent (\"soft and warm\", \"speaking slowly\"). Empty = the voice as it is.":
    "すべてのセリフの話し方 — トーン、速さ、アクセント（「soft and warm」「speaking slowly」など）。空欄なら声そのままです。",
  "Google's Gemini API. Change it only for a proxy that speaks the Gemini API.":
    "Google の Gemini API。Gemini API に対応するプロキシを使う場合だけ変更してください。",
  "A Gemini API key, from aistudio.google.com → Get API key.":
    "Gemini の API キー（aistudio.google.com → Get API key で発行）。",
  "e.g. gemini-4-hydrogen, gemini-4-neon (more capable), gemini-3.8-flash, or gemini-3.5-flash-lite for the quickest replies.":
    "例：gemini-4-hydrogen、gemini-4-neon（より高性能）、gemini-3.8-flash、最速の返答なら gemini-3.5-flash-lite。",
  "Thinking level": "思考レベル",
  "Minimal (Gemini 3 Flash and Flash-Lite)": "最小（Gemini 3 Flash と Flash-Lite）",
  "Extra high (Gemini 4 Neon and Hydrogen)": "最高（Gemini 4 Neon と Hydrogen）",
  "How much Gemini thinks before answering. Thinking can't be turned off on Gemini 4; Low suits conversation, and every current model takes it.":
    "Gemini が答える前にどれだけ考えるか。Gemini 4 では思考をオフにできません。会話には低が適しており、現行のどのモデルでも使えます。",
  "Images and PDFs you attach in chat reach Gemini, and analyze_screen runs on it instead of Grok vision.":
    "チャットで添付した画像と PDF が Gemini に届き、analyze_screen も Grok の画像認識の代わりに Gemini で動きます。",
  "Merged into every request, for Gemini API options the app doesn't set. The app sends Google's content filters switched off (safetySettings). To switch one on, list it here with a threshold of BLOCK_ONLY_HIGH, BLOCK_MEDIUM_AND_ABOVE or BLOCK_LOW_AND_ABOVE; the others stay off. Categories: HARM_CATEGORY_HARASSMENT, _HATE_SPEECH, _SEXUALLY_EXPLICIT, _DANGEROUS_CONTENT, _CIVIC_INTEGRITY.":
    "すべてのリクエストに追加される、アプリが設定しない Gemini API のオプション。アプリは Google のコンテンツフィルターをオフ（safetySettings）にして送信します。有効にしたいものは、threshold を BLOCK_ONLY_HIGH、BLOCK_MEDIUM_AND_ABOVE、BLOCK_LOW_AND_ABOVE のいずれかにしてここに書いてください。ほかはオフのままです。カテゴリ：HARM_CATEGORY_HARASSMENT、_HATE_SPEECH、_SEXUALLY_EXPLICIT、_DANGEROUS_CONTENT、_CIVIC_INTEGRITY。",
  "Every tool description is read on every turn. Small local models answer faster, and stay in character better, without them.":
    "ツールの説明は毎ターンすべて読み込まれます。小さなローカルモデルは、ツールなしの方が速く答え、キャラクターも崩れにくくなります。",
  "All of the companion's tools": "コンパニオンのツールすべて",
  "No tools - talk only": "ツールなし — 会話のみ",
  "Extra request fields (JSON)": "追加のリクエスト項目（JSON）",
  "Merged into every request, for server-specific options, e.g. {\"options\": {\"num_ctx\": 16384}} for Ollama.":
    "すべてのリクエストに追加される、サーバー固有のオプション。例：Ollama なら {\"options\": {\"num_ctx\": 16384}}。",
  "The same Grok voices as realtime calls, speech tags included. Uses your xAI key.":
    "リアルタイム通話と同じ Grok の声（スピーチタグ対応）。xAI キーを使用します。",
  "Default voice": "既定の声",
  "Leave empty to use each companion's own Grok voice.": "空欄なら各コンパニオン自身の Grok の声を使います。",
  "Grok voice (leave empty for the companion's own)": "Grok の声（空欄ならコンパニオン自身の声）",
  "Voice name on the server (e.g. af_heart on Kokoro)": "サーバー上の声の名前（例：Kokoro なら af_heart）",
  "Fish Audio voice id (reference id)": "Fish Audio の voice id（reference id）",
  "Latency": "レイテンシ",
  "xAI optimize_streaming_latency: smaller first chunks start sooner, with a small quality cost at chunk boundaries.":
    "xAI の optimize_streaming_latency：最初の区切りを小さくして早く話し始めます。区切り目の音質がわずかに下がります。",
  "Best quality": "最高品質",
  "Faster first words": "話し始めを速く",
  "Fastest first words": "話し始めを最速に",
  "Local voices (Kokoro-FastAPI, Irodori-TTS-Server, speaches) or any API that serves /v1/audio/speech.":
    "ローカルの音声（Kokoro-FastAPI、Irodori-TTS-Server、speaches）や、/v1/audio/speech に対応する API。",
  "Used for companions without a voice of their own for this setup. af_heart is Kokoro's default voice.":
    "このセットアップ用の声を設定していないコンパニオンに使います。af_heart は Kokoro の既定の声です。",
  "Audio format": "音声フォーマット",
  "WAV describes its own sample rate. Raw PCM starts a little sooner, but needs the rate below.":
    "WAV はサンプルレートを自ら示します。Raw PCM は少し早く始まりますが、下のレートの指定が必要です。",
  "WAV (any sample rate)": "WAV（任意のサンプルレート）",
  "Raw PCM": "Raw PCM",
  "PCM sample rate": "PCM サンプルレート",
  "Only for raw PCM: 24000 for OpenAI and Kokoro.": "Raw PCM のみ：OpenAI と Kokoro は 24000。",
  "Merged into every request - e.g. {\"instructions\": \"...\"} for gpt-4o-mini-tts, or an \"irodori\" options object.":
    "すべてのリクエストに追加されます。例：gpt-4o-mini-tts なら {\"instructions\": \"...\"}、または \"irodori\" のオプション。",
  "Fish Audio": "Fish Audio",
  "Fish Audio voices and voice clones (fish.audio API key).": "Fish Audio の声とボイスクローン（fish.audio の API キー）。",
  "ElevenLabs voices and voice clones (elevenlabs.io API key).": "ElevenLabs の声とボイスクローン（elevenlabs.io の API キー）。",
  "ElevenLabs voice id": "ElevenLabs の音声 ID",
  "From elevenlabs.io → Developers → API keys.": "elevenlabs.io → Developers → API keys から取得します。",
  "eleven_v4 (best quality, audio tags; $0.08 per 1,000 characters), eleven_flash_v2_5 (fastest, ~75 ms, no tags, $0.04), eleven_v3, or eleven_multilingual_v2.":
    "eleven_v4（最高品質、オーディオタグ対応、1,000 文字あたり $0.08）、eleven_flash_v2_5（最速、約 75 ms、タグなし、$0.04）、eleven_v3、または eleven_multilingual_v2。",
  "Default voice (voice id)": "既定の声（音声 ID）",
  "Used for companions without a voice of their own for this setup: the voice id from your ElevenLabs Voices page (a voice's name doesn't work). ElevenLabs' old premade voices are being retired, so pick one of yours or from their library.":
    "このセットアップで自分の声を持たないコンパニオンに使います。ElevenLabs の Voices ページにある音声 ID（声の名前では動きません）。ElevenLabs の旧プリセット音声は廃止予定のため、自分の声かライブラリの声を選んでください。",
  "Stability": "安定性",
  "0-1. Lower is more expressive and varied, higher more even. ElevenLabs default: 0.5.":
    "0〜1。低いほど表情豊かで変化があり、高いほど均一です。ElevenLabs の既定値は 0.5。",
  "Similarity": "類似度",
  "0-1. How closely it holds to the original voice. ElevenLabs default: 0.75.":
    "0〜1。元の声にどれだけ近づけるか。ElevenLabs の既定値は 0.75。",
  "s3-pro (Fish's recommended), s2.1-pro, s2-pro, or s3-pro-free (free, fair-use limits).":
    "s3-pro（Fish の推奨）、s2.1-pro、s2-pro、または s3-pro-free（無料、フェアユース制限あり）。",
  "Default voice (reference id)": "既定の声（reference id）",
  "Used for companions without a voice of their own for this setup.": "このセットアップ用の声を設定していないコンパニオンに使います。",
  "Used for companions without a voice of their own for this setup. The id from the voice's page on fish.audio (32 letters and digits); a voice's name doesn't work.":
    "このセットアップ用の声を設定していないコンパニオンに使います。fish.audio の声のページにある id（英数字 32 文字）を入れてください。声の名前では動きません。",
  "Lowest latency": "最低レイテンシ",
  "Smart Turn (local)": "Smart Turn（ローカル）",
  "Listens to how you speak, not just for silence, to tell a finished thought from a pause mid-sentence (Pipecat Smart Turn v3.2, runs on this computer). With a live transcription engine it ends your turn early, as soon as you sound finished; the engine's own detection stays as the backstop.":
    "無音だけでなく話し方を聞いて、言い終えたのか文の途中の間なのかを見分けます（Pipecat Smart Turn v3.2、このコンピューター上で動作）。ライブ音声認識エンジンでは、言い終えたと判断した時点で早めにターンを終えます。エンジン自身の判定は予備として残ります。",
  "Speech threshold": "発話のしきい値",
  "How sure the voice detector must be that a sound is speech (0-1). Raise it if background noise or the companion's own voice through your speakers keeps interrupting. Pipecat default: 0.7.":
    "音を発話とみなすのに音声検出が必要とする確信度（0〜1）。周囲の雑音やスピーカーから出るコンパニオン自身の声で割り込まれる場合は上げてください。Pipecat の既定値：0.7。",
  "Silence that ends a turn without Smart Turn (ms)": "Smart Turn なしで区切る無音（ms）",
  "Pipecat's voice-detector stop time before it had a turn model: 800 ms.": "ターン判定モデル導入前の Pipecat の音声検出の停止時間：800 ms。",
  "With Smart Turn on, a turn it judges unfinished still ends after this much silence. Pipecat default: 3000 ms.":
    "Smart Turn がオンのとき、話し終えていないと判断した発話もこの無音で区切ります。Pipecat の既定値：3000 ms。",
  "Speech needed to interrupt (ms)": "割り込みに必要な発話（ms）",
  "While the companion is talking, you must speak this long to cut in, so a cough or a \"mm\" doesn't stop them. LiveKit Agents default: 500 ms.":
    "コンパニオンが話している間は、この長さ話すと割り込めます。咳や「うん」で止まらないためです。LiveKit Agents の既定値：500 ms。",
  // Credits
  "Voice pipeline": "音声パイプライン",
  "MIT, Silero Team. The bundled voice detector that hears when you start and stop speaking.":
    "MIT、Silero Team。話し始めと話し終わりを聞き取る、同梱の音声検出。",
  "BSD 2-Clause, Daily. The bundled model that tells a finished thought from a pause; its audio features are ported from Pipecat (portions Apache-2.0, Hugging Face Transformers).":
    "BSD 2-Clause、Daily。言い終えたのか間なのかを見分ける同梱のモデル。音声特徴量のコードは Pipecat から移植（一部 Apache-2.0、Hugging Face Transformers）。",
  // Companion editor
  "How this companion's voice calls run: Grok Realtime, or one of the voice setups from Settings → Models & providers (a speech-to-speech model, or speech to text, brain and voice as separate engines).":
    "このコンパニオンの音声通話の方式：Grok リアルタイム、または 設定 → モデルとプロバイダー の音声セットアップのいずれか（音声対音声モデル、または音声認識・頭脳・音声合成を別々のエンジンで）。",
  "Voice setup": "音声セットアップ",
  "App default (%s)": "アプリの既定（%s）",
  "This companion's voice on this setup's voice server. Kept per server, so switching setups never sends it to a different engine. Leave empty for the setup's default voice.":
    "このセットアップの音声サーバーでのこのコンパニオンの声。サーバーごとに保存されるため、セットアップを切り替えても別のエンジンに送られることはありません。空欄ならセットアップの既定の声。",
  "Text chat runs on the app's Grok text model (Settings → Text model), or on the brain of this companion's voice setup - a local model, OpenAI or Claude, say. Web search needs a brain whose provider runs it; X search is Grok's own.":
    "テキストチャットは、アプリの Grok テキストモデル（設定 → テキストモデル）か、このコンパニオンの音声セットアップの頭脳（ローカルモデル、OpenAI、Claude など）で動きます。ウェブ検索はそれを実行するプロバイダーの頭脳が必要で、X 検索は Grok 専用です。",
  "Text chat brain": "テキストチャットの頭脳",
  "Grok (Settings → Text model)": "Grok（設定 → テキストモデル）",
  "The voice setup's brain (needs a voice setup)": "音声セットアップの頭脳（音声セットアップが必要）",
  "The voice setup's brain: %s": "音声セットアップの頭脳：%s",

  "Text model": "テキストモデル",
  "Summary model": "要約モデル",
  "Imagine model": "Imagine モデル",
  "Imagine quality": "Imagine 品質",
  "Image quality for grok-imagine-image-2.0, the only model that takes it. Medium is sharper but slower and costs more; Auto lets xAI choose (currently low for new images, medium for edits).":
    "grok-imagine-image-2.0 の画質（この設定に対応するのはこのモデルのみ）。中はより精細ですが、時間がかかり料金も高くなります。自動は xAI が選びます（現在は新規画像が低、編集が中）。",
  "Default image resolution": "画像の既定の解像度",
  "On Grok Imagine this uses the image quality and resolution from Settings.":
    "Grok Imagine では、設定の画質と画像の解像度が使われます。",
  "Size of the pictures made; a companion can pick another for a single picture. 1k is the usual default and 1.5k is what grok.com makes; 2k is twice as wide and tall as 1k. Larger is sharper and costs more.":
    "作られる画像のサイズ。コンパニオンは 1 枚ごとに別のサイズを選べます。1k は一般的な既定値、1.5k は grok.com と同じサイズ、2k は 1k の縦横 2 倍です。大きいほど精細で、料金も高くなります。",
  "Imagine video model": "Imagine 動画モデル",
  "Grok Imagine video model used for clips and animated backgrounds.":
    "動画クリップとアニメーション背景に使用される Grok Imagine 動画モデル。",
  "Imagine video edit model": "Imagine 動画編集モデル",
  "Grok Imagine model used to edit or extend a clip. xAI offers these only on grok-imagine-video. Empty = use the Imagine video model.":
    "動画を編集・延長するときに使用される Grok Imagine モデル。xAI はこれらの機能を grok-imagine-video でのみ提供しています。空欄の場合は Imagine 動画モデルを使用します。",
  "Animated background": "アニメーション背景",
  "Attach images": "画像を添付",
  "Image upload failed: %s": "画像のアップロードに失敗しました: %s",
  // Settings: image and video generation (Grok Imagine / Venice AI / ComfyUI tabs)
  "Image and video generation": "画像・動画の生成",
  "What makes the pictures and clips your companions create. Pick a provider for each kind, then set that provider up in its tab below. A companion's \"Image & video tools\" toggle still decides whether it can make them at all.":
    "コンパニオンが作る画像や動画クリップを何で生成するかを決めます。種類ごとにプロバイダーを選び、下のタブでそのプロバイダーを設定します。そもそも作れるかどうかは、コンパニオンの「画像・動画ツール」トグルが決めます。",
  "Pictures companions make or edit in chat and on calls, and the drawn 2D outfits and characters.":
    "チャットや通話でコンパニオンが作成・編集する画像と、描かれる 2D の衣装やキャラクター。",
  "Clips companions make, edit or extend in chat and on calls.": "チャットや通話でコンパニオンが作成・編集・延長する動画クリップ。",
  "New scene backgrounds on voice calls, still or animated.": "音声通話での新しいシーン背景（静止画またはアニメーション）。",
  "Grok Imagine runs on the xAI key or Grok sign-in from \"xAI connection\" above, and is billed by xAI per image and per second of video.":
    "Grok Imagine は上の「xAI 接続」の xAI キーまたは Grok サインインで動き、xAI が画像 1 枚ごと、動画 1 秒ごとに請求します。",
  "Venice AI serves many image and video models, uncensored ones included, on a Venice API key; pick one per kind of request below. Lengths, sizes and shapes a model doesn't offer are fitted to the nearest it does. Venice's blur filter for adult content is switched off: what gets drawn depends on the model you pick. Billed by Venice per image and per second of video.":
    "Venice AI は Venice API キーで、無検閲のものを含む多くの画像・動画モデルを提供します。下でリクエストの種類ごとに 1 つ選びます。モデルが対応していない長さ・サイズ・縦横比は、対応しているもののうち最も近いものに合わせます。成人向けコンテンツに対する Venice のぼかしフィルターはオフにしてあり、何が描かれるかは選んだモデル次第です。料金は Venice が画像 1 枚ごと、動画 1 秒ごとに請求します。",
  "The picked image or image edit model offers quality levels. Higher is sharper but slower and costs more; Auto leaves it to the model.": "選んだ画像モデルまたは画像編集モデルには品質レベルがあります。高いほど精細ですが、遅くなり料金も上がります。自動ではモデルに任せます。",
  "Image quality": "画像の品質",
  "Your own ComfyUI server: any model ComfyUI runs, no per-generation billing.": "自分の ComfyUI サーバー：ComfyUI で動くモデルなら何でも使え、生成ごとの課金もありません。",
  "Pictures featuring the companion, other companions, your photo or library images, and the drawn 2D outfits and characters.":
    "コンパニオン自身、他のコンパニオン、あなたの写真やライブラリ画像が入る画像と、描かれる 2D の衣装やキャラクター。",
  "Clips that open on a given picture.": "指定した画像から始まる動画クリップ。",
  "Clips featuring the companion, other companions, your photo or library images.": "コンパニオン自身、他のコンパニオン、あなたの写真やライブラリ画像が登場する動画クリップ。",
  "Changing an existing clip.": "既存のクリップを変更します。",
  "Continuing an existing clip.": "既存のクリップの続きを作ります。",
  "Venice API keys": "Venice の API キー",
  "Venice pricing": "Venice の料金",
  "Venice AI": "Venice AI",
  "Venice accepted the key": "Venice がキーを受け付けました",
  "no balance to spend": "使える残高がありません",
  "Models": "モデル",
  "Type a Venice model id or pick one from the list. Leave a field empty to switch that kind of request off: the companions are then not offered it.":
    "Venice のモデル ID を入力するか、リストから選びます。欄を空にするとその種類のリクエストはオフになり、コンパニオンには提供されません。",
  "Image model": "画像モデル",
  "Image edit model": "画像編集モデル",
  "Reference to video": "参照画像から動画",
  "Video edit": "動画編集",
  "Video extension": "動画の延長",
  "ComfyUI URL": "ComfyUI の URL",
  "Auth header (optional)": "認証ヘッダー（任意）",
  "Sent on every request. For a rented pod behind a proxy password or a hosted service's API key. Leave empty for a plain local ComfyUI.":
    "すべてのリクエストに付加されます。プロキシパスワード付きのレンタル Pod やホスト型サービスの API キー用です。通常のローカル ComfyUI では空欄のままにしてください。",
  "Test connection": "接続テスト",
  "Connection failed": "接続に失敗しました",
  "free": "空き",
  "no GPU reported": "GPU が報告されていません",
  "Rexclaw in Docker or WSL while ComfyUI runs on Windows? Start ComfyUI with --listen and use that machine's address (from Docker: http://host.docker.internal:8188).":
    "Rexclaw を Docker や WSL で、ComfyUI を Windows で動かしている場合は、ComfyUI を --listen 付きで起動し、そのマシンのアドレスを指定してください（Docker からは http://host.docker.internal:8188）。",
  "Images": "画像",
  "Videos": "動画",
  "Backgrounds (voice calls)": "背景（音声通話）",
  "Grok Imagine (xAI)": "Grok Imagine（xAI）",
  "Local (ComfyUI)": "ローカル（ComfyUI）",
  "Workflows": "ワークフロー",
  "In ComfyUI, load a template for the model you want (Qwen Image Edit for image edits, Wan 2.2 image-to-video for clips, …), run it once so its models download, then Workflow → Export (API) and load that file here. Nothing needs renaming: the prompt, LoadImage, seed, size and length inputs are detected. Put {prompt} inside the positive prompt text to keep the rest as a fixed style prefix.":
    "ComfyUI で使いたいモデルのテンプレート（画像編集なら Qwen Image Edit、クリップなら Wan 2.2 image-to-video など）を読み込み、モデルをダウンロードするために一度実行してから、Workflow → Export (API) で書き出したファイルをここに読み込みます。名前の変更は不要です：プロンプト、LoadImage、シード、サイズ、長さの入力は自動検出されます。ポジティブプロンプトの中に {prompt} と書くと、残りの部分が固定のスタイル接頭辞として保持されます。",
  "Text to image": "テキストから画像",
  "Image edit (references)": "画像編集（参照画像）",
  "Text to video": "テキストから動画",
  "Image to video": "画像から動画",
  "Pictures from a description alone, and still backgrounds.": "説明文だけから作る画像と、静止背景。",
  "Pictures featuring the companion, other companions, your photo or library images, and the drawn 2D outfits and characters. Needs LoadImage node(s).": "コンパニオン自身、他のコンパニオン、あなたの写真やライブラリ画像が入る画像と、描かれる 2D の衣装やキャラクター。LoadImage ノードが必要です。",
  "Clips from a description alone, and animated backgrounds.": "説明文だけから作る動画クリップと、アニメーション背景。",
  "Clips that open on a given picture, or on the companion.": "指定した画像、またはコンパニオンの姿から始まる動画クリップ。",
  "prompt": "プロンプト",
  "no prompt node": "プロンプトノードなし",
  "not set": "未設定",
  "loaded": "読み込み済み",
  "Load JSON": "JSON を読み込む",
  "That file is not a ComfyUI API-format workflow.": "そのファイルは ComfyUI の API 形式ワークフローではありません。",
  "Could not read that workflow.": "そのワークフローを読み込めませんでした。",
  "Turn director model": "ターンディレクターモデル",
  "Model for the group-call turn director (a one-token \"who speaks next\" classification on every group-call turn). Latency matters more than intelligence here — use the fastest non-reasoning model available. Empty = fall back to the Text Model.":
    "グループ通話のターンディレクター用モデル（毎ターン「次は誰が話すか」を 1 トークンで判定）。知能より低遅延が重要 — 利用可能な最速の非推論モデルを指定してください。空欄の場合はテキストモデルにフォールバックします。",

  // ── Settings: you ─────────────────────────────────────────────────────
  "You": "あなた",
  "Display name (optional)": "表示名（任意）",
  "Default companion": "デフォルトのコンパニオン",
  "Language": "言語",
  "UI language — stored in this browser. Companions follow the language you speak regardless.":
    "UI の言語 — このブラウザに保存されます。コンパニオンは設定に関わらず、あなたが話す言語に合わせます。",
  "Include my name in the system prompt": "システムプロンプトに自分の名前を含める",
  "Your photo (optional)": "あなたの写真（任意）",
  "If set, any companion with Grok Imagine enabled can feature you in a generated image or video, using this photo as reference. Only upload one you're comfortable being used that way.":
    "設定すると、Grok Imagine が有効なコンパニオンは誰でも、この写真を参照としてあなたを生成画像・動画に登場させられるようになります。この用途で使われても構わないと思える写真だけをアップロードしてください。",
  "Your photo": "あなたの写真",
  "Could not remove photo": "写真を削除できませんでした",

  // ── Settings: context management ──────────────────────────────────────
  "Conversation length": "会話の長さ",
  "The thresholds and word limits here are for Grok Realtime calls and Grok text chat. A voice setup sets its own on its brain (Models & providers above), for the calls and text chat that run on it.":
    "ここでのしきい値と語数の上限は、Grok Realtime の通話と Grok のテキストチャット用です。音声セットアップは、その頭脳の設定（上の モデルとプロバイダー）で独自に決め、それで動く通話とテキストチャットに使われます。",
  "Grok Realtime calls: summarise after (tokens)": "Grok Realtime の通話：要約するまで（トークン）",
  "Grok text chat: summarise after (tokens)": "Grok のテキストチャット：要約するまで（トークン）",
  "Recent turns kept verbatim": "そのまま残す直近ターン数",
  "Not running yet: no decision model is set up. Enter a Jev key or install the local model under \"Decision model\" below.":
    "まだ動いていません：判断モデルが設定されていません。下の「判断モデル」で Jev のキーを入力するか、ローカルモデルをインストールしてください。",
  "Not running yet: no decision model is set up. Enter a Jev key or install the local model above.":
    "まだ動いていません：判断モデルが設定されていません。上で Jev のキーを入力するか、ローカルモデルをインストールしてください。",
  "Grok summary word limit (low)": "Grok の要約の語数（下限）",
  "Grok summary word limit (high)": "Grok の要約の語数（上限）",
  "These two apply to every conversation, whatever it runs on.": "次の 2 つは、何で動いていてもすべての会話に適用されます。",
  "Summary word limit (low)": "要約の語数（下限）",
  "When a summary passes the high limit, it is rewritten down to about this many words, relationship milestones first. 0 = off (summaries keep growing).":
    "要約が上限を超えたら、関係の節目を優先してこの語数程度まで書き直します。0 = オフ（要約は増え続けます）。",
  "Summary word limit (high)": "要約の語数（上限）",
  "Below this, new conversation is added to the summary and older text is left as it is. Above it, the summary is rewritten down to the low limit.":
    "この語数までは新しい会話を要約に追記し、既存の文章はそのまま残します。超えたら下限まで書き直します。",
  "A companion can only hold so much of a conversation in mind at once, so long ones are condensed as they go. Once a conversation has exceeded summarization threshold tokens since its last summary, the older part is boiled down into a short recap and carried forward in its place, while the most recent turns are kept word for word. Your companion keeps the gist of everything that came before, and the immediate thread stays sharp. Mid-call this happens during a natural pause, so it never interrupts you. Long-term memory and the full transcript stay accessible either way — condensed conversations are stored as episodes your companion can look up again with its recall tool.":
    "コンパニオンが一度に把握できる会話量には限りがあるため、長い会話は進行に合わせて圧縮されます。前回の要約以降、会話が要約しきい値のトークン数を超えると、古い部分は短い要約にまとめられてその代わりに引き継がれ、直近のやり取りはそのままの言葉で保持されます。これにより、コンパニオンはそれまでの流れの要点を保ちつつ、目の前の話題を鮮明に把握できます。通話中は会話の自然な区切りで実行されるため、話の邪魔になることはありません。長期記憶と全文の記録はいずれの場合もアクセス可能です — 圧縮された会話はエピソードとして保存され、コンパニオンは recall ツールで再び参照できます。",
  "How many of the newest messages are left out of the recap and carried forward word for word.":
    "要約に含めず、そのままの言葉で引き継ぐ直近メッセージの件数です。",
  "Transcript messages shown on resume": "再開時に表示するメッセージ数",
  "Most-recent messages loaded into the transcript when a conversation is resumed; 0 shows everything. Older messages stay stored — this only affects what is painted on screen, not what the companion remembers.":
    "会話を再開したときにトランスクリプトへ読み込む直近メッセージの件数です。0 ですべて表示します。古いメッセージも保存されたままで、画面に描画される範囲だけが変わり、コンパニオンの記憶には影響しません。",

  // ── Settings: cost optimization ───────────────────────────────────────
  "Grok Realtime calls": "Grok Realtime の通話",
  "xAI bills a Realtime call for every connected minute and for each message replayed when a conversation is resumed. These keep that down; calls on a voice setup don't need them.":
    "xAI は Realtime の通話を、接続している 1 分ごとと、会話を再開したときに送り直すメッセージ 1 件ごとに課金します。これらはその費用を抑える設定で、音声セットアップでの通話には不要です。",
  "Resuming a voice conversation sends its history back to xAI one message at a time, at about $0.004 per message, so a 250-message backlog costs about $1 on every resume. With the roll-up on, the older messages are bundled into a single message, which cuts that to a few cents. Every word is still sent, but the bundled part arrives as one transcript, so your companion may recall it a little less sharply than the recent turns kept whole. Most useful if you resume often for short exchanges. Note: every summarization trims the message backlog, so a resume costs the most just before one is due.":
    "音声での会話を再開すると、履歴がメッセージ 1 件ずつ xAI に送り直され、1 件あたり約 $0.004 かかります。そのため、250 メッセージ分がたまっていると、再開のたびに約 $1 かかります。履歴のまとめをオンにすると、古いメッセージが 1 件にまとめられ、これが数セントになります。すべての語句はそのまま送信されますが、まとめられた部分は 1 つの記録として届くため、そのまま残す直近のターンに比べて、コンパニオンの記憶がやや曖昧になる可能性があります。短いやり取りのために頻繁に再開する場合に特に役立ちます。注：要約が行われるたびにたまったメッセージは減るため、再開のコストが最も高くなるのは次の要約の直前です。",
  "Roll up older history when resuming a conversation":
    "会話の再開時に古い履歴をまとめる",
  "Recent turns kept whole": "そのまま残す直近ターン数",
  "How many of the most recent messages stay as separate turns, exactly as they are sent today. Everything older is bundled. Higher keeps more of the conversation's natural shape and costs a little more; 0 bundles everything.":
    "直近の何件のメッセージを、現在と同じように個別のやり取りとして送信するかを指定します。それより古いものはまとめられます。大きくすると会話の自然な形がより多く保たれますが、コストはわずかに増えます。0 にするとすべてまとめられます。",
  "xAI drops an idle call at 15 minutes regardless. 0 turns this off. Calls on a voice setup stay connected - they cost little or nothing while quiet.":
    "xAI は、無操作の通話を 15 分で必ず切断します。0 で無効になります。音声セットアップでの通話は接続したままです。静かな間の費用はほとんど、またはまったくかかりません。",
  "End the call after this many idle minutes": "この分数だけ何も起きなければ通話を終了",
  "Group call max companion turns in a row": "グループ通話でのコンパニオン同士の最大連続ターン数",
  "In a group call, how many times the companions may answer each other in a row before one hands the conversation back to you. Higher allows longer banter between them; every turn is a reply, so it costs more.":
    "グループ通話で、コンパニオン同士が続けて応答できる回数です。この回数に達すると、会話があなたに戻されます。大きくするとコンパニオン同士のやり取りが長く続きますが、ターンごとに応答が発生するため費用が増えます。",

  // ── Settings: hotkeys ─────────────────────────────────────────────────
  "Hotkeys": "ホットキー",
  "Click a shortcut to record a new one, then press the keys you want. Backspace clears it, Escape keeps what was there. Shortcuts apply once you save.":
    "ショートカットをクリックしてから使いたいキーを押すと登録されます。Backspace で解除、Escape で変更を取り消します。ショートカットは保存すると有効になります。",
  "Use these shortcuts system-wide (desktop app)":
    "これらのショートカットをシステム全体で使う（デスクトップアプリ）",
  "The shortcuts work while you are in another application, but those key combinations stop reaching other programs while Rexclaw runs. With system-wide shortcuts off, they only work while a Rexclaw window has focus. If typing breaks elsewhere (Ctrl+Alt types AltGr characters on some keyboards), pick different keys.":
    "ショートカットは他のアプリを使っている間も動作しますが、Rexclaw の起動中はそのキーの組み合わせが他のプログラムに届かなくなります。システム全体のショートカットをオフにすると、Rexclaw のウィンドウにフォーカスがあるときだけ動作します。他のアプリで入力がおかしくなる場合（一部のキーボードでは Ctrl+Alt が AltGr の入力に使われます）は、別のキーを選んでください。",
  "Another application already owns these shortcuts, so they do nothing here: %s":
    "これらのショートカットは他のアプリケーションがすでに使用しているため、ここでは動作しません：%s",
  "This is a browser tab, so shortcuts only work while it has focus, and the avatar-window ones do nothing — they need the desktop app.":
    "これはブラウザのタブのため、ショートカットはこのタブにフォーカスがあるときのみ動作し、アバターウィンドウ関連の項目は動作しません（デスクトップアプリが必要です）。",
  "Call": "通話",
  "Desktop avatar": "デスクトップアバター",
  "App window": "アプリウィンドウ",
  "desktop app": "デスクトップアプリ",
  "Press keys…": "キーを押してください…",
  "Not set": "未設定",
  "Click, then press the keys to use": "クリックしてから使いたいキーを押します",
  "Back to the default (%s)": "デフォルトに戻す（%s）",
  "Restore default shortcuts": "ショートカットを既定値に戻す",
  "Another action uses this shortcut — only one of them will run.":
    "このショートカットは他の操作でも使われています — 実行されるのは一方だけです。",
  "Without a modifier key this swallows the key in every other application.":
    "修飾キーがないと、他のすべてのアプリケーションでこのキーが使えなくなります。",
  "Resume the last call / end the call": "前回の通話を再開／通話を終了",
  "No call: picks the conversation back up where it left off (or starts fresh when there is nothing to resume). In a call: ends it.":
    "通話していないとき：前回の続きから会話を再開します（再開できる会話がなければ新しく開始）。通話中：通話を終了します。",
  "Start a new conversation / end the call": "新しい会話を開始／通話を終了",
  "No call: begins from scratch, without resuming (and without replaying history to xAI). In a call: ends it.":
    "通話していないとき：常に最初から始めます（再開せず、履歴を xAI に再送もしません）。通話中：通話を終了します。",
  "Mute / unmute the microphone": "マイクのミュート切り替え",
  "Muting does not reduce what xAI charges — a connected call bills by the minute either way.":
    "ミュートしても xAI の料金は下がりません — 接続中の通話はいずれにせよ分単位で課金されます。",
  "Start / stop screen sharing": "画面共有の開始／停止",
  "Picking a screen needs a click, so the first use opens the picker rather than sharing outright.":
    "画面の選択にはクリックが必要なため、最初は共有ではなく選択画面が開きます。",
  "Pop the avatar out / back in": "アバターをポップアウト／戻す",
  "Open the mascot settings window": "マスコット設定ウィンドウを開く",
  "Works with the controls hidden too — the same window as the island's ⚙ and the tray entry.":
    "コントロールを隠していても使えます — アイランドの ⚙ やトレイの項目と同じウィンドウです。",
  "The same handoff as the pop-out button: a live call is ended and resumed in the other window.":
    "ポップアウトボタンと同じ引き継ぎです。通話中の場合はいったん終了し、もう一方のウィンドウで再開します。",
  "Ghost mode (clicks pass through)": "ゴーストモード（クリックが背面に通る）",
  "Show / hide the avatar controls": "アバターの操作パネルを表示／非表示",
  "Cycle the window size": "ウィンドウサイズを切り替え",
  "Movement mode": "移動モード",
  "Chat preferences": "チャットの設定",
  "Clear (back to default)": "クリア（既定に戻す）",
  "Discard": "破棄",
  "Could not render the avatar.": "アバターを描画できませんでした。",
  "Portrait generation failed": "ポートレートの生成に失敗しました",
  "Portrait — generated here, or the thumbnail embedded in the main VRM. Updates when the VRM changes (after Save).":
    "ポートレート — ここで生成するか、メイン VRM に埋め込まれたサムネイルを使います。VRM を変更すると（保存後に）更新されます。",
  "Render the avatar and save the shot beside the VRM (the VRM file itself is not modified). Face portraits are used in lists; full-body ones show the outfit and are what the companion uses for pictures of themselves in text chat.":
    "アバターを描画して VRM の隣にショットを保存します（VRM ファイル自体は変更されません）。顔のポートレートは一覧で使われ、全身のものは衣装が写り、テキストチャットでコンパニオンが自分の写真として使います。",
  "Render this outfit and save the shot beside its VRM (the VRM file itself is not modified).":
    "この衣装を描画して VRM の隣にショットを保存します（VRM ファイル自体は変更されません）。",
  "On voice calls the companion opens the conversation as soon as the call connects, instead of waiting for you to speak. Off by default - every call then starts with a turn from them.":
    "音声通話では、あなたが話すのを待たずに、接続と同時にコンパニオンが会話を切り出します。既定ではオフ — オンにすると毎回の通話が相手のターンから始まります。",
  "Only score changes of at least this size play the effect — small routine nudges stay invisible, so the hearts keep meaning something. Default 5 (the normal per-call maximum).":
    "この大きさ以上のスコア変化のときだけエフェクトを再生します — 小さな日常的な増減は表示されないので、ハートの意味が保たれます。既定は 5（通常の 1 通話あたりの最大値）。",
  "Whole screen (this display, taskbar excluded)": "画面全体（このディスプレイ、タスクバーを除く）",
  "Full": "全画面",
  "Face view / full body": "顔ビュー／全身ビュー",
  "Move to the top-left corner": "左上に移動",
  "Move to the top-right corner": "右上に移動",
  "Move to the bottom-left corner": "左下に移動",
  "Move to the bottom-right corner": "右下に移動",
  "Move to the next monitor": "次のモニターに移動",
  "Keeps the corner it is parked in; cycles back to the first monitor after the last.":
    "置かれている位置（隅）は保たれます。最後のモニターの次は最初に戻ります。",
  "Immersive view (hide all UI)": "没入ビュー（UI をすべて隠す）",
  "H on its own does the same thing while the Voice tab has focus.":
    "ボイスタブにフォーカスがあるときは H だけでも同じ操作ができます。",
  "Open the transcript window": "トランスクリプトウィンドウを開く",

  // ── Settings: voice activation (wake phrases) ─────────────────────────
  "Voice activation": "音声起動",
  "Say a companion's wake phrase, such as \"hey Eve\", to start a call hands-free. Set the phrase per companion on the Companions tab. Listening runs entirely on this machine. The microphone stays on while it listens, so your system will show its mic indicator.":
    "「ヘイ、イヴ」のようなコンパニオンのウェイクフレーズを言うと、ハンズフリーで通話を開始できます。フレーズは Companions タブでコンパニオンごとに設定します。聞き取りはすべてこのマシン上で行われます。聞き取り中はマイクがオンのままになるため、OS のマイクインジケーターが表示されます。",
  "Standby listening for wake phrases": "ウェイクフレーズのスタンバイリスニング",
  "Wake phrase language": "ウェイクフレーズの言語",
  "Language of the offline model that spots the phrases — pick the language you'll SAY them in. Changing it downloads that language's model (~40-50 MB, one-time).":
    "フレーズを検出するオフラインモデルの言語です — フレーズを「話す」言語を選んでください。変更するとその言語のモデル（約 40〜50 MB、一度だけ）がダウンロードされます。",
  "Status": "状態",
  "Not listening": "リスニングしていません",
  "Listening in another window": "別のウィンドウでリスニング中",
  "Starting…": "開始しています…",
  "Downloading speech model… %s%%": "音声モデルをダウンロード中… %s%%",
  "Loading speech model…": "音声モデルを読み込み中…",
  "Listening for wake phrases": "ウェイクフレーズを待機中",
  "Applies when you save. Companions without a wake phrase are simply not listened for.":
    "保存すると適用されます。ウェイクフレーズのないコンパニオンは単に検出対象になりません。",
  "Wake phrase (voice activation)": "ウェイクフレーズ（音声起動）",
  "With standby listening enabled (Settings → Voice activation), saying this phrase while no call is live starts one with this companion. Keep it 2-4 words and distinctive — e.g. 'hey Eve'. Leave empty to opt this companion out.":
    "スタンバイリスニングが有効なとき（設定 → 音声起動）、通話していない間にこのフレーズを言うと、このコンパニオンとの通話が始まります。2〜4 語の特徴的なフレーズにしてください — 例：「ヘイ、イヴ」。空にするとこのコンパニオンは対象外になります。",
  "e.g. 'hey %s'": "例：「ヘイ、%s」",
  "On wake phrase": "ウェイクフレーズを聞いたとき",
  "Resume the last conversation": "前回の会話を再開",
  "Start a new conversation": "新しい会話を開始",
  "Time-aware resume (note how long it has been)": "時間を意識した再開（経過時間をメモ）",
  "When you resume a conversation, a dated note tells the companion when the two of you last spoke and how long ago that was, so it can pick up naturally after hours or days instead of mid-sentence. The note is visible in the transcript, which is why this is off by default.": "会話を再開すると、最後に話した日時とその経過時間を記した日付入りのメモがコンパニオンに渡され、数時間や数日の空白の後でも途中からではなく自然に再開できます。メモはトランスクリプトに表示されるため、既定ではオフです。",
  "End-call tool (hang up on request)": "通話終了ツール（頼まれたら切る）",

  // ── Settings: desktop app ─────────────────────────────────────────────
  "Check for updates when Rexclaw starts": "Rexclaw の起動時にアップデートを確認する",
  "When a new version is out, Rexclaw asks before downloading it and installs it only when you choose to restart. With this off, it checks only when you use the button below.":
    "新しいバージョンがあると、ダウンロードの前に確認し、再起動を選んだときにだけインストールします。オフにすると、下のボタンを押したときだけ確認します。",
  "Check for updates": "アップデートを確認",
  "Desktop app": "デスクトップアプリ",
  "Launch Rexclaw when you sign in to your computer": "パソコンにサインインしたとき Rexclaw を起動する",
  "Starts Rexclaw by itself each time you sign in. Pair it with mascot mode below to have your companion waiting on the desktop.":
    "サインインするたびに Rexclaw が自動で起動します。下のマスコットモードと組み合わせると、コンパニオンがデスクトップで待っていてくれます。",
  "Mascot mode opens Rexclaw as the pop-out avatar on your desktop instead of the app window. Pop back in from the avatar's controls or the tray icon. Applies from the next launch.":
    "マスコットモードでは、Rexclaw がアプリウィンドウではなく、デスクトップ上のポップアウトしたアバターとして起動します。アバターの操作パネルかトレイアイコンから通常のウィンドウに戻せます。次回の起動から反映されます。",
  "Open in mascot mode": "マスコットモードで起動する",
  "Hide the avatar between calls": "通話していない間はアバターを隠す",
  "The avatar hides while no call is live and pops back up when one starts. Pairs well with voice activation. While hidden, the tray icon brings it back.":
    "通話していない間はアバターが消え、通話が始まると再び現れます。音声起動と相性抜群。非表示の間はトレイアイコンから戻せます。",
  "Could not save that.": "保存できませんでした。",

  // ── Stream captions ───────────────────────────────────────────────────
  "Stream captions": "配信用字幕",
  "Show captions": "字幕を表示する",
  "Their words on screen as they speak, in a strip you can place anywhere.":
    "話している言葉を、好きな場所に置ける帯に表示します。",
  "Move or resize the captions": "字幕の位置とサイズを変える",
  "Shows a frame to drag and resize. Turn off to leave just the words.":
    "ドラッグとサイズ変更用の枠を表示します。オフにすると文字だけが残ります。",
  "Captions": "字幕",
  "Caption lines": "字幕の行数",
  "Caption size": "字幕のサイズ",
  "Small": "小",
  "Large": "大",
  "Extra large": "特大",
  "Lines stay for": "字幕の表示時間",
  "3 seconds": "3秒",
  "5 seconds": "5秒",
  "7 seconds": "7秒",
  "10 seconds": "10秒",
  "15 seconds": "15秒",
  "Drag to move, corner to resize": "ドラッグで移動、角でサイズ変更",
  "Done": "完了",
  "Resize": "サイズ変更",
  "Your companion's words appear here as they speak.": "コンパニオンが話すと、ここに言葉が表示されます。",
  "Their words along the bottom as they speak, live-subtitle style.": "話している言葉をライブ字幕のように画面下に表示します。",

  // ── Mascot settings window ────────────────────────────────────────────
  "Mascot settings": "マスコット設定",
  "Open mascot settings": "マスコット設定を開く",
  "The desktop mascot is part of the desktop app. Open this window from there.":
    "デスクトップマスコットはデスクトップアプリの機能です。このウィンドウはそちらから開いてください。",
  "The avatar isn't popped out. Most settings come alive when it is.":
    "アバターはポップアウトされていません。ほとんどの設定はポップアウトすると有効になります。",
  "Pop out avatar": "アバターをポップアウト",
  "Emotions & gestures": "感情とジェスチャー",
  "Companion & call": "コンパニオンと通話",
  "Pop back in": "アプリウィンドウに戻す",
  "Transcript window": "トランスクリプトウィンドウ",
  // The same window driving the Voice view (Settings → General opens it).
  "Voice view controls": "ボイスビューのコントロール",
  "Controls window": "コントロールウィンドウ",
  "Voice view in separate windows": "ボイスビューを別ウィンドウで操作",
  "For a second monitor, or while streaming: the Voice view's controls (call, outfits, backgrounds, look, gestures, songs, toys) and the conversation, each in a window of its own, so the scene itself can run with nothing over it.":
    "サブモニターや配信向け：ボイスビューのコントロール（通話、衣装、背景、見た目、ジェスチャー、歌、おもちゃ）と会話をそれぞれ別ウィンドウに出せるので、シーン自体は何も重ねずに表示できます。",
  "The Voice view isn't answering: the app window is closed, or the avatar is popped out as the desktop mascot (it has its own settings window).":
    "ボイスビューが応答していません。アプリウィンドウが閉じているか、アバターがデスクトップマスコットとしてポップアウトされています（マスコットには専用の設定ウィンドウがあります）。",
  "Over the scene": "シーン上の表示",
  "Everything over the scene goes, and the app window goes full screen. H or Esc over there brings it back.":
    "シーンに重なる表示をすべて隠し、アプリウィンドウを全画面にします。アプリウィンドウで H または Esc を押すと元に戻ります。",
  "Play on the desktop avatar right away, call or no call.":
    "通話の有無にかかわらず、デスクトップのアバターで即座に再生されます。",
  "Behavior": "動作",
  "Ghost mode": "ゴーストモード",
  "Clicks pass through to whatever is behind the window, and the avatar fades out of the cursor's way.":
    "クリックはウィンドウを素通りして背後のアプリに届き、アバターはカーソルを避けてフェードします。",
  "Follow the cursor": "カーソルを追う",
  "Eyes and head track your mouse across the desktop.":
    "目と頭がデスクトップ上のマウスを追いかけます。",
  "Keep the avatar above every other window.":
    "アバターを常に他のすべてのウィンドウの前面に表示します。",
  "Full body view": "全身ビュー",
  "Fade to": "フェード時の不透明度",
  "Roaming": "お散歩",
  "Roam the desktop": "デスクトップをお散歩",
  "Between calls your companion leaves the window and wanders the whole screen: along the bottom and over your windows, sitting on them, napping while you're away, doodling. Clicks pass through them. A call brings them back. On Windows they hear whether anything is playing (the sound stays on this computer), so a stream or a video you're watching keeps them awake.":
    "通話の合間、コンパニオンがウィンドウを出て画面じゅうを歩き回ります。画面の下やウィンドウの上を歩き、腰かけたり、留守中に昼寝したり、落書きしたり。クリックはコンパニオンを素通りします。通話が始まるとウィンドウに戻ります。Windows では何かが再生中かどうかを聞き取るので（音はこのパソコンの外には出ません）、配信や動画を見ているあいだは起きています。",
  "Play with what's on the screen": "画面のものであそぶ",
  "Every twenty seconds or so while they roam, a screenshot goes to the decision model to find links, videos, pictures and the like, so they can eat a link or sit on a video. Needs Jev (a TypeSafe API key and the jev-preview model) or a local Valen model, picked in Settings → Decision model. Whatever is on the screen goes in those screenshots, so turn this off before opening anything private. On Windows they also dance to your music and jump at loud sounds.":
    "お散歩中は20秒ほどごとにスクリーンショットを判断モデルに送り、リンクや動画、画像などを探します。リンクを食べたり動画の上に座ったりできるようになります。設定 → 判断モデルで選んだ Jev（TypeSafe の API キーと jev-preview モデル）か、ローカルの Valen モデルが必要です。画面に映っているものはすべてスクリーンショットに含まれるので、見られたくないものを開く前にオフにしてください。Windows では音楽に合わせて踊ったり、大きな音にびっくりしたりもします。",
  "help!": "たすけて！",
  "100%!": "100%！",
  "NOPE": "ダメ！",
  "BONK!": "ポカッ！",
  "squeak": "ピコッ",
  "click!": "カチッ！",
  "call me? ☎": "電話する？ ☎",
  "ROAR!": "ガオー！",
  "hmph": "ふんっ",
  "KEEP OUT": "立入禁止",
  "…ok fine": "…もういいよ",
  "Size while roaming": "お散歩中のサイズ",
  "Nap after": "お昼寝まで",
  "%s min away": "離席 %s 分",
  "Never": "しない",
  "Stop roaming: back into the window": "お散歩をやめてウィンドウに戻る",
  "Roam the desktop between calls": "通話の合間にデスクトップをお散歩",
  "Between calls the companion wanders the whole screen. Clicks pass through them while they roam.":
    "通話の合間、コンパニオンが画面じゅうを歩き回ります。お散歩中はクリックがコンパニオンを素通りします。",
  "hi!": "やあ！",
  "%s was here": "%s 参上！",
  "uh oh…": "あれ…",
  "VRRRR!": "ブオオオ！",
  "BEEP BEEP!": "プップー！",
  "look what I found!": "見て見て、拾った！",
  "wheee!": "わーい！",
  "POMF!": "ポンッ！",
  "SPLAT!": "ベチャッ！",
  "KABOOM!": "ドカーン！",
  "FWOOSH!": "シュバッ！",
  "BOOM!": "ドーン！",
  "POW!": "ドカッ！",
  "CORNER!": "角っこ！",
  "YOU WON'T BELIEVE THIS!": "信じられない！",
  "NOT CLICKBAIT": "釣りじゃないよ",
  "(GONE WRONG)": "（大失敗）",
  "BOO!": "わっ！",
  "hehe": "えへへ",
  "CATCH!": "釣れた！",
  "whoa!": "わわっ！",
  "Try one now": "今すぐ試す",
  "Do it": "やってみる",
  "The ones that play with the screen look at it first, and only happen when Jev finds something for them (a link to eat, a face, a video).":
    "画面であそぶものは先に画面を見て、Jev が相手になるもの（食べるリンク、顔、動画など）を見つけたときだけ起こります。",
  "THWIP!": "シュッ！",
  "eek!": "ひゃっ！",
  "ow ow ow!": "いたたた！",
  "my umbrella!": "わたしの傘！",
  "hello…?": "だれかいる…？",
  "ta-da!": "じゃーん！",
  "oof!": "うぐっ！",
  "noooo…": "うそぉ…",
  "yum!": "おいしい！",
  "SPLOOSH!": "バシャッ！",
  "is it over…?": "もう終わった…？",
  "POOF!": "ボフッ！",
  "meow?": "にゃー？",
  "mrrp!": "にゃっ！",
  "meow meow!": "にゃーにゃー！",
  "MEOW.": "ニャー。",
  "awww!": "かわいい〜！",
  "good friend!": "いい子だね！",
  "AWOOGA!": "アウーガ！",
  "a ship…?": "船…？",
  "AHOY!": "おーい！",
  "all aboard!": "乗船！",
  "…what was that?": "…今の何？",
  "KRAKEN!": "クラーケン！",
  "and STAY out!": "もう来ないでよね！",
  "a treasure map!": "宝の地図だ！",
  "X marks the spot!": "バツ印のところだ！",
  "CLUNK!": "ゴツン！",
  "+%s doubloons!": "金貨 +%s 枚！",
  "the books balance!": "帳簿もぴったり！",
  "CHOMP!": "パクッ！",
  "PTOOEY!": "ペッ！",
  "…thanks, Gerald?": "…ありがとう、ジェラルド？",
  "whoa…": "わあ…",
  "best day ever!": "最高の日！",
  "Do you suppose the desktop dreams of us?": "デスクトップも、ぼくらの夢を見るのかな？",
  "Ribbit. Or is it?": "ケロ。…本当に？",
  "Every window is a pond, if you sit by it long enough.": "長く座っていれば、どの窓も池になる。",
  "Captain! The books balance.": "船長！帳簿ぴったりです。",
  "All hands accounted for, Captain!": "船長、全員そろっております！",
  "Snip snip. Carry on, Captain.": "チョキチョキ。どうぞ続けて、船長。",
  "deep, Sal.": "深いね、サル。",
  "thanks, Rex!": "ありがとう、レックス！",
  "SQUAWK!": "ギャーッ！",
  "…Admiral?": "…提督？",
  "adventurer": "冒険者",
  "You need an axe to chop down this tree.": "この木を切るには斧が必要です。",
  "You swing your axe at the tree.": "木に向かって斧を振った。",
  "You get some logs.": "原木を手に入れた。",
  "+%s xp": "+%s 経験値",
  "A bird's nest falls out of the tree.": "木から鳥の巣が落ちてきた。",
  "Congratulations, you just advanced a Woodcutting level.": "おめでとうございます、伐採レベルが上がりました。",
  "Your Woodcutting level is now %s.": "伐採レベルが %s になりました。",
  "92! nearly there!": "92！あと少し！",
  "%s of %s xp: 92 is half of 99.": "経験値 %s / %s：92 は 99 の半分です。",
  "…half.": "…半分。",
  "it's a chicken?": "ニワトリ？",
  "Flee from me, %s!": "逃げるがいい、%s！",
  "Oh dear, you are dead!": "おやおや、死んでしまった！",
  "…it was a chicken.": "…ニワトリだったのに。",
  "Ah, so you are there, %s. Take this lamp and make your wish.": "おお、そこにいたか、%s。このランプを受け取り、願いを言うがよい。",
  "You rub the lamp…": "ランプをこすった…",
  "Choose a skill": "スキルを選ぶ",
  "Agility": "敏捷",
  "Runecraft": "ルーン作成",
  "Napping": "お昼寝",
  "Your wish has been granted.": "願いは叶えられた。",
  "You have been awarded %s Napping experience!": "お昼寝の経験値を %s 獲得しました！",
  "worth it.": "その価値はあった。",
  "Sandwiches, %s!": "サンドイッチだよ、%s！",
  "You think I made these just for fun?!!?": "遊びで作ったと思ってるのかい？！！？",
  "You look hungry to me. I tell you what - have a baguette on me.": "お腹が空いてそうだね。よし、バゲットをおごってあげよう。",
  "Take your pick": "ひとつどうぞ",
  "Baguette": "バゲット",
  "Meat pie": "ミートパイ",
  "Chocolate bar": "チョコバー",
  "Doughnut": "ドーナツ",
  "ooh, chocolate.": "わ、チョコだ。",
  "Hey, I didn't say you could have that!": "ちょっと、それをあげるなんて言ってないよ！",
  "…where am I?": "…ここどこ？",
  "SNAP!": "パンッ！",
  "Hey! I got the cracker!": "やった！クラッカーが当たった！",
  "+%s gp": "+%s gp",
  "mine.": "あげない。",
  "That'sss a very nice desktop you have there…": "いいデスクトップだねぇ…シューッ…",
  "aw man.": "あーあ。",
  "%s was blown up by Creeper": "%s はクリーパーに爆破された",
  "…I'll fix it.": "…直しておくね。",
  "straight down. what could go wrong.": "真下に掘るだけ。何も起きないよね。",
  "aaaaaaAAAA": "あああああアアアア",
  "Advancement Made!": "進捗達成！",
  "Caves & Cliffs": "洞窟と崖",
  "planned that.": "計算どおり。",
  "%s hit the ground too hard": "%s は地面に激突した",
  "ow.": "いたた。",
  "…that doesn't go there.": "…そこじゃないよ。",
  "Interior Decorating": "模様替え",
  "watch this.": "見ててね。",
  "caught one!": "つかまえた！",
  "eggs!": "たまご！",
  "found them all!": "ぜんぶ見つけた！",
  "hehe, got you!": "えへへ、びっくりした？",
  "merry Christmas!": "メリークリスマス！",
  // December (roam_gags_christmas.js): the advent door, …
  "today's door!": "今日のとびら！",
  "the last door!": "最後のとびら！",
  "the Rexmaw, under the stars!": "星空の下のレックスモー号！",
  "Sal's catching snowflakes!": "サルが雪をつかまえてる！",
  "mince pies and cocoa!": "ミンスパイとココア！",
  "evening, Gerald!": "こんばんは、ジェラルド！",
  "Rex is counting the snowflakes": "レックスが雪を数えてる",
  "Evie, don't shake it!": "エヴィ、振っちゃだめ！",
  "the Admiral, on patrol!": "提督、見回り中！",
  "a star is baked!": "焼きたてのスター誕生！",
  "room for one more by the fire": "たき火のそば、もう一人入れるよ",
  "a sky whale!": "空飛ぶクジラ！",
  "it's snowing in there too!": "あの中でも雪が降ってる！",
  "Scupper's first snow!": "スカッパー、はじめての雪！",
  "who put a hat on the Kraken?!": "クラーケンに帽子をかぶせたの誰？！",
  "a cracker! dibs on the crown": "クラッカーだ！王冠は予約ね",
  "Basil! good hiding spot": "バジル！いい隠れ場所だね",
  "sunken candy canes!": "海に沈んだキャンディケイン！",
  "Biscuit's learning a carol": "ビスケットがクリスマスソングを練習中",
  "a candy cane forest!": "キャンディケインの森！",
  "Encore! Encore!": "アンコール！アンコール！",
  "Pip, you need a scarf!": "ピップ、マフラーしなきゃ！",
  "an elephant?! in the snow?!": "ゾウ？！雪の中に？！",
  "Barnacle, is that your present?": "バーナクル、それプレゼント？",
  "wait… did you see that?!": "待って…今の見た？！",
  "everyone's here!": "みんないる！",
  // … the fairy lights, …
  "this place needs lights!": "ここ、ライトが足りない！",
  "much better!": "ずっといい感じ！",
  "now it's Christmas!": "これでクリスマスだね！",
  // … Santa in the chimney, …
  "THUNK!": "ズボッ！",
  "ho ho… help?": "ホーホー…助けて？",
  "…Santa?!": "…サンタさん？！",
  "HNNG!": "ふんぬっ！",
  "HEAVE!": "せーのっ！",
  "HO HO HO! Thank you!": "ホーホーホー！ありがとう！",
  "for you. No peeking till Christmas!": "きみに。クリスマスまで開けちゃだめだよ！",
  "…one peek?": "…ちょっとだけ？",
  // … and the carollers.
  "carollers!": "聖歌隊だ！",
  "fa la la la la!": "ファララララ！",
  "Merry Christmas, Captain!": "メリークリスマス、船長！",
  "HAPPY NEW YEAR!": "あけましておめでとう！",
  "ow!": "いたっ！",
  "got it!": "キャッチ！",
  "Whole character instead of the face. Drag to rotate, scroll to zoom, Shift + drag to move. In a group call, Shift + drag a companion to move just them, Shift + right-drag to turn them, and scroll while holding to resize them.":
    "顔のアップではなく全身を表示。ドラッグで回転、スクロールでズーム、Shift＋ドラッグで移動。グループ通話ではコンパニオンを Shift＋ドラッグでそのコンパニオンだけ移動、Shift＋右ドラッグで向きを変更、つかんだままスクロールでサイズ変更できます。",
  "Look": "見た目",
  "Show a background": "背景を表示",
  "Lighting": "ライティング",
  "Studio": "スタジオ",
  "Sunny day": "晴れの日",
  "Golden hour": "夕暮れ",
  "Night neon": "ナイトネオン",
  "Flat": "フラット",
  "Overcast": "曇り",
  "Moonlight": "月明かり",
  "Candlelight": "キャンドル",
  "Stage spotlight": "ステージスポット",
  "Backlit": "逆光",
  "Default lighting": "デフォルトのライティング",
  "Default effects": "デフォルトのエフェクト",
  "Default ambience": "デフォルトのアンビエンス",
  "Effects preset selected whenever this background is switched to. Leave blank to keep the current selection.":
    "この背景に切り替えるたびに選択されるエフェクトプリセット。空欄なら現在の選択を維持します。",
  "Ambience layer selected whenever this background is switched to. Leave blank to keep the current selection.":
    "この背景に切り替えるたびに選択されるアンビエンスレイヤー。空欄なら現在の選択を維持します。",
  "None (keep current)": "なし（現在の設定を維持）",
  "Lighting preset selected whenever this background is switched to. Leave blank to keep the current selection.":
    "この背景に切り替えたときに選択されるライティングプリセット。空欄なら現在の選択を維持します。",
  "Effects": "エフェクト",
  "Soft bloom": "ソフトブルーム",
  "Anime colour": "アニメ撮影風カラー",
  "Portrait": "ポートレート",
  "Cinematic": "シネマティック",
  "Art style": "画風",
  "Oil painting": "油彩",
  "Watercolour": "水彩",
  "Manga ink": "漫画のペン入れ",
  "Risograph": "リソグラフ",
  "Pixel art (retro)": "ドット絵（レトロ）",
  "Pixel art (chunky)": "ドット絵（粗め）",
  "Pixel art (fine)": "ドット絵（細かめ）",
  "Repaint the whole scene live in a medium: oil on canvas, watercolour, manga ink and screentone, a three-colour risograph print or pixel art. Your companion keeps moving, talking and blinking inside the painting.":
    "シーン全体をリアルタイムで描き直します：キャンバスの油彩、水彩、漫画のペンとスクリーントーン、三色のリソグラフ印刷、ドット絵。コンパニオンは絵の中でも動き、話し、まばたきします。",
  "Repaint your companion live in a medium, like a paper cut-out on the desktop.":
    "コンパニオンをリアルタイムで画材風に描き直します。デスクトップの上の切り絵のように。",
  "Ambience": "アンビエンス",
  "Rain": "雨",
  "Snow": "雪",
  "Cherry petals": "桜の花びら",
  "Fireflies": "蛍",
  "Embers": "火の粉",
  "Focus lines": "集中線",
  "Weather and atmosphere around your companion: rain, snow, drifting cherry petals, fireflies, rising embers or manga focus lines. They show on the desktop mascot too.":
    "コンパニオンの周りの天気と雰囲気：雨、雪、舞う桜の花びら、蛍、舞い上がる火の粉、漫画の集中線。デスクトップマスコットにも表示されます。",
  "Mood-reactive ambience": "気分に反応するアンビエンス",
  "Their mood picks the ambience: petals when happy, rain when sad, embers when angry, fireflies when relaxed, focus lines when surprised, then back to your choice.":
    "気分がアンビエンスを選びます。嬉しいと花びら、悲しいと雨、怒ると火の粉、リラックスすると蛍、驚くと集中線。その後はあなたの選択に戻ります。",
  "Mood marks": "感情マーク",
  "Their mood picks the ambience, then back to your pick.":
    "気分がアンビエンスを選び、その後はあなたの選択に戻ります。",
  "Manga-style marks by their head when their mood changes.":
    "気分が変わると頭のそばに漫符が現れます。",
  "Hair and clothes dodge the cursor, ruffle on quick sweeps and bounce when clicked.":
    "髪や服がカーソルを避け、素早い操作でなびき、クリックすると弾みます。",
  "Manga-style marks pop up by their head when their mood changes: a ♪ when happy, an anger mark when angry, an exclamation mark when surprised, a rain cloud when sad, a sigh puff when relaxed.":
    "気分が変わると頭のそばに漫符が現れます：嬉しいときは♪、怒ると怒りマーク、驚くと「！」、悲しいと雨雲、リラックスするとため息。",
  "Touch physics": "タッチ物理",
  "Hair, skirts and other swinging parts move out of the cursor's way, ruffle with quick mouse sweeps, and bounce when clicked.":
    "髪やスカートなどの揺れる部分がカーソルを避けて動き、素早いマウス操作でなびき、クリックすると弾みます。",
  "Window size": "ウィンドウサイズ",
  "Or scroll on the avatar (face view) for fine control.":
    "アバター上でスクロールしても微調整できます（フェイスビュー時）。",
  "Custom size": "カスタムサイズ",
  "Width (px)": "幅（px）",
  "Height (px)": "高さ（px）",
  "Apply": "適用",
  "Screen width": "画面の幅",
  "Set the width to this display's full width": "幅をこのディスプレイいっぱいに設定",
  "Screen height": "画面の高さ",
  "Set the height to this display's full height (taskbar excluded)":
    "高さをこのディスプレイいっぱいに設定（タスクバーを除く）",
  "Placement": "配置",
  "Snap to corner": "コーナーに配置",
  "Next monitor": "次のモニターへ",
  "Visibility & startup": "表示と起動",
  "Hide avatar controls": "アバターの操作パネルを隠す",
  "The floating controls never show, even on hover. Right-click the avatar or use the tray to get back here.":
    "フローティング操作パネルをホバーしても一切表示しません。ここに戻るにはアバターを右クリックするかトレイを使ってください。",
  "Start as the desktop companion instead of the app window. From the next launch.":
    "アプリウィンドウではなくデスクトップのコンパニオンとして起動します。次回の起動から。",
  "Call ended after %s minutes with nothing happening.":
    "%s 分間なにも操作がなかったため通話を終了しました。",

  // ── Settings: companions ──────────────────────────────────────────────
  "Companions": "コンパニオン",
  "Restore presets": "プリセットを復元",
  "Re-create any deleted preset companions (Eve, Ara, Rex, Sal, Leo) with their original prompts. Existing companions are untouched.":
    "削除したプリセットコンパニオン（Eve・Ara・Rex・Sal・Leo）を元のプロンプトで再作成します。既存のコンパニオンには影響しません。",
  "New companion": "新しいコンパニオン",
  "Search companions…": "コンパニオンを検索…",
  "Search avatars…": "アバターを検索…",
  "No matches.": "一致するものはありません。",
  "Edit companion": "コンパニオンを編集",
  "Reset to stock": "初期設定に戻す",
  "Portrait — the thumbnail embedded in the main VRM. Updates when the VRM changes (after Save).": "ポートレート — メイン VRM に埋め込まれたサムネイルです。VRM を変更すると（保存後に）更新されます。",
  "Put this bundled companion's prompt, voice, avatar, wake phrase and tool settings back to how they shipped. Loads into the form — Save to apply, Discard to back out. Conversations, memories, lore and affection progress are kept.": "この同梱コンパニオンのプロンプト、音声、アバター、ウェイクフレーズ、ツール設定を出荷時の状態に戻します。フォームに読み込まれるだけなので、「保存」で反映、「破棄」で取り消せます。会話、記憶、ロア、好感度の進行は保持されます。",
  "Could not load the stock settings": "初期設定を読み込めませんでした",
  "voice:": "ボイス：",
  "Delete companion": "コンパニオンを削除",
  "Delete %s? This permanently removes the companion plus all its sessions, transcripts and memories.":
    "%s を削除しますか？ コンパニオンとそのセッション・トランスクリプト・メモリがすべて完全に削除されます。",
  "%s deleted.": "%s を削除しました。",
  "%s saved.": "%s を保存しました。",
  "Restored: %s.": "復元しました：%s。",
  "All preset companions are already present.": "プリセットコンパニオンはすべて揃っています。",
  "Restore failed": "復元に失敗しました",
  "Voice (built-in name or custom xAI voice id)": "ボイス（組み込み名またはカスタム xAI ボイス ID）",
  "Speech speed": "話す速さ",
  "How fast this companion talks on voice calls: 1.0 is the voice's normal pace, lower is slower (down to 0.7), higher is faster (up to 1.5). Takes effect from the next call.":
    "音声通話でこのコンパニオンが話す速さです。1.0 がボイス本来のペースで、下げるとゆっくり（最小 0.7）、上げると速く（最大 1.5）なります。次の通話から反映されます。",
  "Transcription key terms (comma-separated)": "文字起こしのキーワード（カンマ区切り）",
  "Names and words this companion's conversations use, so your speech is transcribed with the right spelling on voice calls — people, places, in-jokes, game words. Comma-separated, up to 100 terms of 50 characters each. Leave empty for none.":
    "このコンパニオンとの会話で使う名前や言葉です。音声通話であなたの話した言葉が正しい表記で文字起こしされるようにします — 人名、地名、内輪ネタ、ゲーム用語など。カンマ区切りで、1 語 50 文字まで、最大 100 語。空欄なら使いません。",
  "e.g. Minecraft, Mochi, Aldermoor": "例：Minecraft, Mochi, Aldermoor",
  "Avatar": "アバター",
  "(no avatar)": "（アバターなし）",
  "Reasoning effort (text mode)": "推論エフォート（テキストモード）",
  "System prompt": "システムプロンプト",
  "Computed voice prompt (read-only)": "算出されたボイスプロンプト（読み取り専用）",
  "Exactly what a solo voice session receives: the environment preamble, the system prompt, and the dynamic tool/expression/memory sections. Includes unsaved edits on this page.":
    "ソロボイスセッションが受け取る内容そのものです：環境プリアンブル、システムプロンプト、動的なツール・表現・メモリのセクション。このページの未保存の編集も反映されます。",
  "≈ tokens — system prompt: %s voice, %s text · tools: %s voice (%s tools), %s text (%s tools)":
    "≈ トークン数 — システムプロンプト：ボイス %s、テキスト %s · ツール：ボイス %s（%s 個）、テキスト %s（%s 個）",
  "Estimated from characters-per-token ratios measured with Grok's tokenizer on English text (within a few percent there); a prompt written in Japanese or similar reads low. Text chats get a slightly different prompt and a different tool set (no avatar or call tools, plus create_voicemail and code execution).":
    "Grok のトークナイザーで英語テキストを計測した「1トークンあたりの文字数」から概算しています（英語なら誤差数％）。日本語などで書かれたプロンプトは実際より少なく表示されます。テキストチャットではプロンプトが少し異なり、ツール構成も異なります（アバター・通話ツールなし、create_voicemail とコード実行あり）。",
  "Could not compute the prompt preview": "プロンプトプレビューを算出できませんでした",
  "Computing…": "算出中…",
  "When to call (shown to other companions for group calls)":
    "呼ぶタイミング（グループ通話で他のコンパニオンに表示）",
  "Shown to OTHER companions inside their add_agent_to_call tool so they know when to bring this companion into a live group call. Leave empty and other companions only see the name.":
    "他のコンパニオンの add_agent_to_call ツール内に表示され、このコンパニオンをいつ通話に呼ぶべきかの判断材料になります。空欄の場合、他のコンパニオンには名前のみが表示されます。",
  "e.g. 'Sales specialist — call for pricing, quotes, or negotiation roleplay.'":
    "例：「営業スペシャリスト — 価格・見積もり・交渉ロールプレイのときに呼んでください。」",

  // Affection meter
  "Affection": "好感度",
  // One-time offer before the first call/chat (AffectionOfferDialog)
  "Affection meter": "好感度メーター",
  "this companion": "このコンパニオン",
  "%s can keep an affection score that carries across calls. They start a little reserved and warm up as you get to know them, and how you treat them matters.":
    "%s は通話をまたいで持ち越される好感度スコアを持てます。最初は少し控えめで、あなたを知るにつれて打ち解けていきます。あなたの接し方が影響します。",
  "It adds their affection rules to every prompt plus an occasional silent tool call, so it uses a few more tokens. You can change this any time in the companion's settings.":
    "毎回のプロンプトに好感度ルールが追加され、ときどき無音のツール呼び出しが入るため、トークンを少し多く消費します。コンパニオンの設定からいつでも変更できます。",
  "Turn on the affection meter for %s": "%s の好感度メーターをオンにする",
  "Continue": "続行",
  "Enable affection meter": "好感度メーターを有効化",
  "Gives the companion a persistent affection score it adjusts in small steps via the adjust_affection tool as your relationship warms or cools. The current score and your affection rules below are injected into every session prompt, and score changes play a heart effect around the avatar.":
    "コンパニオンに永続的な好感度スコアを持たせます。関係が温まったり冷めたりすると adjust_affection ツールで少しずつ調整されます。現在のスコアと下の好感度ルールは毎セッションのプロンプトに注入され、スコアが変化するとアバターの周りにハートのエフェクトが再生されます。",
  "Affection animations": "好感度アニメーション",
  "Play the heart effect around the avatar (and mascot) when the score changes. With this off the meter still works — adjustments just happen invisibly.":
    "スコアが変化したときにアバター（とマスコット）の周りでハートのエフェクトを再生します。オフにしてもメーター自体は機能します — 調整が目に見えなくなるだけです。",
  "Current score": "現在のスコア",
  "Where the relationship stands right now. Normally the companion moves this itself, a few points at a time — edit it here to set a starting point, or to reset or hand-tune the relationship.":
    "現在の関係の状態です。通常はコンパニオン自身が数ポイントずつ動かします。開始値の設定、リセット、手動調整をしたいときにここで編集してください。",
  "Max score": "最大スコア",
  "The top of the scale — the score is kept between 0 and this.":
    "スケールの上限です。スコアは 0 からこの値の間に保たれます。",
  "Levels": "レベル数",
  "How many tiers the scale splits into. The companion's level is its score tier — write your affection rules against these levels.":
    "スケールを何段階に分けるかです。コンパニオンのレベルはスコアの段階に対応します。好感度ルールはこのレベルを基準に書いてください。",
  "Max change per adjustment": "1 回の調整での最大変化",
  "The most the companion can move the score in a single adjust_affection call — keeps the relationship building over many sessions instead of jumping levels in one turn.":
    "adjust_affection の 1 回の呼び出しでスコアを動かせる上限です。関係が 1 ターンで一気にレベルを跳び越えず、多くのセッションを通じて育つようにします。",
  "Max change (major events)": "最大変化（重大イベント）",
  "The clamp for severity-major calls — the rare relationship-defining events your affection rules describe (a confessed betrayal, a life-marking moment). Sized in points; two levels' worth by default.":
    "severity が major の呼び出しに適用される上限です。好感度ルールに記述された、関係を決定づけるまれなイベント（裏切りの告白、人生の節目となる出来事など）に使われます。ポイント単位で、デフォルトは 2 レベル分です。",
  "Affection rules (when to raise or lower the score, and how behaviour changes per level)":
    "好感度ルール（スコアを上げ下げするタイミングと、レベルごとの振る舞いの変化）",
  "Injected into every session prompt together with the current score — the companion is told to review these rules before every reply and shape its behaviour to the current level. Left empty, the level simply colours its warmth naturally.":
    "現在のスコアと一緒に毎セッションのプロンプトへ注入されます。コンパニオンは返答のたびにこのルールを確認し、現在のレベルに合わせて振る舞いを変えるよう指示されます。空欄の場合は、レベルに応じて自然に温かさが変わります。",
  "Leave empty to let the level simply colour the companion's warmth.":
    "空欄にすると、レベルに応じてコンパニオンの温かさが自然に変わります。",
  "Affection — level %s of %s. The companion adjusts this as your relationship evolves.":
    "好感度 — レベル %s / %s。関係の変化に合わせてコンパニオンが調整します。",

  // Agent flags
  "Tools": "ツール",
  "General": "一般",
  "wake:": "ウェイク：",
  "Voice & brain": "声と頭脳",
  "Summarise at (tokens)": "要約するサイズ（トークン）",
  "Once a request to this brain reaches this size - the companion's prompt (about 18,000 tokens) plus the conversation - the older part is summarised. Lower keeps replies quick; a local model needs it under its loaded context length, with room for the reply. 0 = never.":
    "この頭脳へのリクエストがこのサイズ（コンパニオンのプロンプト約 18,000 トークンと会話の合計）に達すると、古い部分を要約します。小さくすると返答が速く保たれます。ローカルモデルでは、読み込んだコンテキスト長より小さく、返答の余裕を残した値にしてください。0 = 要約しない。",
  "When a summary passes the high limit, it is rewritten down to about this many words. 0 = off (summaries keep growing).":
    "要約が上限を超えたら、この語数程度まで書き直します。0 = オフ（要約は増え続けます）。",
  "Below this, new conversation is added to the summary as it is; above it, the summary is rewritten down to the low limit.":
    "この語数までは新しい会話を要約にそのまま追記し、超えたら下限まで書き直します。",
  "Can see images": "画像を認識できる",
  "Turn on for a vision model (e.g. Qwen3.5, Gemma 4, a \"VL\" build with its projector loaded). Images you attach in chat reach it, and analyze_screen runs on it instead of Grok vision.":
    "画像認識モデル（Qwen3.5、Gemma 4、プロジェクター付きの「VL」版など）ならオンにします。チャットで添付した画像がモデルに届き、analyze_screen も Grok の画像認識の代わりにこのモデルで動きます。",
  "Unmarked tools run in the app and work with any brain, local ones included. Tools marked xAI use your xAI API key, and are left out while none is set.":
    "印のないツールはアプリ内で動き、ローカルを含むどの頭脳でも使えます。xAI の印があるツールは xAI API キーを使い、キーが未設定の間は提供されません。",
  "Uses your xAI API key when the companion uses it (billed by xAI). Not offered while no key is set.":
    "コンパニオンが使うときに xAI API キーを使います（xAI の課金）。キーが未設定の間は提供されません。",
  "The bot plans its moves on the connection picked in Game integrations → Minecraft: Grok on your xAI API key, OpenAI, Claude, or a server on your computer.":
    "ボットは ゲーム連携 → Minecraft で選んだ接続で行動を計画します：xAI API キーの Grok、OpenAI、Claude、または自分のコンピューター上のサーバー。",
  "xAI · OpenAI · Claude · local": "xAI・OpenAI・Claude・ローカル",
  "Grok or brain vision": "Grok または頭脳の画像認識",
  "Selfies, screenshots and clips run in the app. analyze_screen looks with the companion's own brain when it can see images (OpenAI, Claude, Gemini or a local vision model, on the brain's quick model), otherwise with Grok vision on your xAI API key; left out when neither is available.":
    "自撮り・スクリーンショット・クリップはアプリ内で動きます。analyze_screen は、コンパニオンの頭脳が画像を認識できる（OpenAI、Claude、Gemini、ローカルの画像認識モデル。頭脳のクイックモデルを使用）ならその頭脳で、そうでなければ xAI API キーで Grok の画像認識を使って見ます。どちらも使えないときは提供されません。",
  "Finds things on the screen with the decision model picked in Settings → Decision model: Jev on your TypeSafe API key (billed by TypeSafe), or a local Valen model. Not offered with a model that doesn't take screenshots, or while none is set up.":
    "設定 → 判断モデルで選んだ判断モデルで、画面上のものを見つけます。TypeSafe API キーで使う Jev（TypeSafe の課金）か、ローカルの Valen モデルです。スクリーンショットに対応していないモデルを選んでいるとき、または未設定のときは提供されません。",
  "Grok or setup voice": "Grok またはセットアップの声",
  "Recorded in the voice the companion has on calls: Grok's (your xAI API key, billed by xAI), or its voice setup's voice (OpenAI, Fish, Kokoro...). Left out when neither can speak.":
    "通話と同じ声で録音します。Grok の声（xAI API キー、xAI の課金）か、音声セットアップの声（OpenAI、Fish、Kokoro など）です。どちらも話せないときは提供されません。",
  "Runs on the companion's own brain when its voice setup's brain is OpenAI or Claude (their search, code and file reading, on the brain's quick model for quick checks); otherwise on Grok with your xAI API key (billed by xAI).":
    "コンパニオンの音声セットアップの頭脳が OpenAI か Claude なら、その頭脳で動きます（検索・コード・ファイル読み取り。クイックチェックは頭脳のクイックモデル）。それ以外は xAI API キーで Grok を使います（xAI の課金）。",
  "xAI, Venice or ComfyUI": "xAI・Venice・ComfyUI",
  "Each tool renders on Grok Imagine with your xAI API key, on Venice AI with your Venice API key, or on your own ComfyUI server - pick per tool in Settings → Image and video generation. A tool whose engine can't run is left out.":
    "各ツールは xAI API キーで Grok Imagine、Venice API キーで Venice AI、または自分の ComfyUI サーバーで生成します。ツールごとに 設定 → 画像・動画の生成 で選べます。エンジンが動かせないツールは提供されません。",
  "Follows Image & video tools' engines (Settings → Image and video generation).":
    "画像・動画ツールのエンジン（設定 → 画像・動画の生成）に従います。",
  "xAI account": "xAI アカウント",
  "The Grok Build CLI signs in to your xAI account.": "Grok Build CLI は xAI アカウントにサインインして動きます。",
  "Grok brain": "Grok 頭脳",
  "Runs inside xAI's Grok models: only a companion whose brain is Grok has it.":
    "xAI の Grok モデル内で動きます。頭脳が Grok のコンパニオンだけが使えます。",
  "Grok voice for videos and songs (built-in name or custom xAI voice id)":
    "動画と歌用の Grok の声（内蔵の名前またはカスタム xAI 音声 ID）",
  "%s (the setup's default)": "%s（セットアップの既定）",
  "required - this setup has no default voice": "必須 — このセットアップに既定の声がありません",
  "Which of this engine's voices speaks the script. Leave empty for the voice setup's default voice.":
    "このエンジンのどの声でスクリプトを読み上げるか。空欄なら音声セットアップのデフォルトの声を使います。",
  "the setup's default voice": "セットアップのデフォルトの声",
  "Used by Grok text chat (Settings → Text model) and by this companion's delegated tasks. A voice setup's brain has its own reasoning setting.":
    "Grok のテキストチャット（設定 → テキストモデル）と、このコンパニオンの委任タスクで使われます。音声セットアップの頭脳には独自の推論設定があります。",
  "Provider tools": "プロバイダーのツール",
  "Tools the brain's provider runs itself, like remote MCP servers: xAI, OpenAI's own API or Anthropic. A brain on your own computer doesn't have them.":
    "リモート MCP サーバーと同じく、頭脳のプロバイダー（xAI、OpenAI 本家の API、Anthropic）自身が実行するツールです。自分のコンピューター上の頭脳では使えません。",
  "Not on calls with this brain: %s.": "この頭脳では通話で使えません：%s。",
  "Not in text chat with its brain: %s.": "その頭脳ではテキストチャットで使えません：%s。",
  "Runs at the brain's provider: xAI, OpenAI's own API or Anthropic. A local brain doesn't have it.":
    "頭脳のプロバイダー（xAI、OpenAI 本家の API、Anthropic）側で動きます。ローカルの頭脳では使えません。",
  "Runs at the brain's provider for xAI, OpenAI's own API, Claude and Gemini. For any other brain, local ones included, the app does the searching.":
    "xAI、OpenAI 本家の API、Claude、Gemini の頭脳ではそのプロバイダー側で動きます。それ以外の頭脳（ローカルを含む）では、アプリ自身が検索します。",
  "avatar:": "アバター：",
  "Avatar control tools": "アバター操作ツール",

  // Expression style fields
  "Signature gestures (optional)": "特徴的なジェスチャー（任意）",
  "Appended to the built-in avatar-expression instructions every voice session gets, under a 'Your signature gestures' heading. Name the gestures that are characteristically THIS companion's and the moments that call for them. The general mechanics are already covered - leave empty and the generic guidance stands alone.":
    "毎ボイスセッションに注入される組み込みのアバター表現指示に、「Your signature gestures」見出しの下で追記されます。このコンパニオンならではのジェスチャーと、それを使う場面を記述してください。一般的な仕組みは既に説明済みです。空欄の場合は汎用の指示のみになります。",
  "Gestures for reference: %s, plus any custom gestures on the avatar.":
    "参考までに利用できるジェスチャー：%s（アバターのカスタムジェスチャーも追加されます）。",
  "e.g. 'spin for a playful twirl on a real success; shoot as a terse copy-that.'":
    "例：「本当の成功には spin で軽やかに一回転、shoot は短い『了解』の合図。」",
  "Signature speech tags (optional)": "特徴的なスピーチタグ（任意）",
  "Appended to the built-in speech-tag instructions every Grok voice session gets, under a 'Your signature tags' heading. Name the tags that are characteristically THIS companion's and the moments that call for them; two or three example lines in their voice work well. The general mechanics are already covered - leave empty and the generic guidance stands alone.":
    "毎 Grok ボイスセッションに注入される組み込みのスピーチタグ指示に、「Your signature tags」見出しの下で追記されます。このコンパニオンならではのタグと、それを使う場面を記述してください。その口調での例文を2〜3行入れると効果的です。一般的な仕組みは既に説明済みです。空欄の場合は汎用の指示のみになります。",
  "Grok voice renders expression tags in speech. Inline: %s. Wrapping: %s. All of them are always available.":
    "Grok ボイスは音声に表現タグを反映します。インライン：%s。ラッピング：%s。すべて常に利用できます。",
  "Speech tags (%s)": "スピーチタグ（%s）",
  "the companion's Grok voice": "コンパニオンの Grok ボイス",
  "Warm and playful, a little breathy.": "温かく遊び心があり、少し息まじりに。",
  "Everything this companion is told about expression tags on this voice, on calls and for voice messages: how the tags work and which exist. A voice engine with tags of its own (Fish Audio) starts with its default text; trim the lists, reword it, or add this companion's signature tags at the end. For any other voice it starts empty and nothing is taught: if the model behind it understands tags, describe them here. Saved empty, it goes back to the default.":
    "この音声の表現タグについて、通話とボイスメッセージでこのコンパニオンに伝える内容のすべてです（タグの仕組みと種類）。独自のタグを持つ音声エンジン（Fish Audio）では、最初にそのデフォルトの文章が入っています。一覧を絞る、書き換える、末尾にこのコンパニオンならではのタグを加える、といった編集ができます。それ以外の音声では最初は空で、何も教えません。その音声のモデルがタグを理解するなら、ここに書いてください。空で保存するとデフォルトに戻ります。",
  "Nothing is taught about tags on this voice. If its model understands any, describe them here: how they are written, which exist, and when this companion uses them.":
    "この音声では、タグについて何も教えません。モデルがタグを理解する場合は、書き方・種類・このコンパニオンが使う場面をここに書いてください。",
  "This voice has expression tags of its own, so companions are taught those instead of Grok's, on calls and for voice messages. Each companion's version is in its editor (Speech tags).":
    "この音声には独自の表現タグがあるため、通話でもボイスメッセージでも、コンパニオンには Grok のタグの代わりにそちらを教えます。コンパニオンごとの内容は、その編集画面（スピーチタグ）にあります。",
  "This voice runs on %s, not xAI: the script is sent to it as written, so Grok's speech tags aren't rendered, {voice …} lines don't switch voices, and nothing is billed by xAI.":
    "この音声は xAI ではなく %s で動きます。スクリプトは書かれたとおりに送られるため、Grok のスピーチタグは表現されず、{voice …} 行で声は切り替わりません。xAI の課金もありません。",
  "Speech tags for this voice": "この音声のスピーチタグ",
  "%s speech characters": "読み上げ %s 文字",
  "e.g. 'Favour [breath] and <slow> for weight; [chuckle] for dry humor.'":
    "例：「重みを出すときは [breath] と <slow> を、乾いたユーモアには [chuckle] を好んで使う。」",
  "Call-companion tool (group calls)": "コンパニオン呼び出しツール（グループ通話）",
  "Companion texting (text_companion)": "コンパニオンテキスト（text_companion）",
  "Web search": "Web 検索",
  "X search": "X 検索",
  "Grok Imagine": "Grok Imagine",
  "Memory": "メモリ",
  "Core memory cap": "コア記憶の上限",
  "Maximum number of \"core\" memories (name, preferences, ongoing projects, and the like) pinned verbatim into every session prompt. Recall memories, searched on demand, aren't affected. Raise it for a longer pinned profile at the cost of prompt tokens; lower it to keep sessions lean. When the cap is hit, the companion is nudged to use its own judgement about what to forget — not simply the oldest core memory.":
    "「コア」記憶（名前、好み、進行中のプロジェクトなど）として、毎セッションのプロンプトにそのまま常時挿入される件数の上限です。必要に応じて検索されるリコール記憶には影響しません。上限を上げるとプロフィールをより長く固定できますが、プロンプトのトークン消費が増えます。下げるとセッションを軽量に保てます。上限に達すると、単に一番古いコア記憶を忘れるのではなく、何を忘れるべきかコンパニオン自身の判断で考えるよう促されます。",
  "Code execution (text)": "コード実行（テキスト）",

  // History tab (its title is "History" — above)

  // Confirm dialog
  "Are you sure?": "本当によろしいですか？",
  "Confirm": "確認",

  // Pager
  "Previous page": "前のページ",
  "Next page": "次のページ",
  "Records per page": "1 ページあたりの件数",

  // Lore stories
  "Lore stories": "ロアストーリー",
  "The full shared archive, across all companions. Each companion can recall the stories tagged with their name via the recall_stories tool.":
    "全コンパニオン共有のアーカイブ全体です。各コンパニオンは recall_stories ツールで、自分の名前がタグ付けされたストーリーを呼び出せます。",
  "Search title, text, characters, tags…": "タイトル・本文・キャラクター・タグを検索…",
  "All characters": "すべてのキャラクター",
  "All tags": "すべてのタグ",
  "%s of %s stories": "%s / %s 件のストーリー",
  "Download the stories as a JSON file (respects the character filter)":
    "ストーリーを JSON ファイルとしてダウンロードします（キャラクターフィルターが適用されます）",
  "Import a lore JSON file — stories are matched by title, existing ones are kept":
    "ロア JSON ファイルをインポートします。ストーリーはタイトルで照合され、既存のものは維持されます",
  "Imported %s stories (%s duplicates skipped).":
    "%s 件のストーリーをインポートしました（重複 %s 件をスキップ）。",
  "None of the characters (%s) match an existing companion, so no companion will be able to recall this story. Save anyway?":
    "キャラクター（%s）はいずれも既存のコンパニオンと一致しないため、どのコンパニオンもこのストーリーを呼び出せません。それでも保存しますか？",
  "No characters are tagged, so no companion will be able to recall this story. Save anyway?":
    "キャラクターがタグ付けされていないため、どのコンパニオンもこのストーリーを呼び出せません。それでも保存しますか？",
  "Lore stories can be added after the companion is saved.":
    "ロアストーリーは、コンパニオンの保存後に追加できます。",
  "Add story": "ストーリーを追加",
  "Written stories from this companion's past, recalled on demand via the recall_stories tool. Tag every character present in the story; stories are shared, so a story tagged with several companions appears for each of them.":
    "このコンパニオンの過去を綴ったストーリーで、recall_stories ツールから必要に応じて呼び出されます。ストーリーに登場するキャラクター全員をタグ付けしてください。ストーリーは共有されるため、複数のコンパニオンをタグ付けしたストーリーはそれぞれに表示されます。",
  "No stories yet.": "ストーリーはまだありません。",
  "Read": "読む",
  "Hide": "隠す",
  "Story title": "ストーリータイトル",
  "Lore stories (recall_stories)": "ロアストーリー（recall_stories）",
  "Lets the companion look up its lore stories on demand (recall_stories). Only offered when at least one story below is tagged with the companion's name.":
    "コンパニオンが必要に応じてロアストーリーを参照できるようにします（recall_stories）。下のストーリーにコンパニオンの名前がタグ付けされている場合にのみ提供されます。",
  "Built-in xAI voice names such as ara work as-is. For a custom voice, create or clone one in the xAI console (console.x.ai) and paste its voice id here. Custom voices only work on an xAI API key, not while signed in with Grok.":
    "ara などの xAI 組み込みボイス名はそのまま使えます。カスタムボイスは xAI コンソール（console.x.ai）で作成またはクローンし、そのボイス ID をここに貼り付けてください。カスタムボイスは xAI API キーでのみ使え、Grok でサインイン中は使えません。",
  "Fast text model (delegate tool)":
    "高速テキストモデル（委任ツール）",
  "Quicker, shallower text model that delegate_task can pick with model='fast' for looking at images, screenshots and clips or reading short documents. Empty = same as the Text model.":
    "delegate_task が model='fast' で選べる、より速く浅いテキストモデルです。画像やスクリーンショット、クリップの確認、短い文書の読み取りに使います。空欄 = テキストモデルと同じ。",
  "Web & X searches per reply": "返信あたりの Web / X 検索回数",
  "How many web and X searches xAI may run inside one text reply (chats, heartbeats, companion texts). Each search re-reads the whole conversation. Past this, the reply is stopped and written again without searching, marked \"search limit\". Other tools, including code and MCP, don't count. 0 = no limit.":
    "テキスト返信 1 回（チャット、ハートビート、コンパニオン間のテキスト）の中で xAI が実行できる Web 検索と X 検索の回数です。検索のたびに会話全体を読み直します。超えるとその返信を止め、検索なしで書き直し、「検索上限」と表示します。コード実行や MCP など他のツールは数えません。0 = 上限なし。",
  "xAI max turns (all xAI tools)": "xAI 最大ターン数（すべての xAI ツール）",
  "Sent to xAI as max_turns: its own limit on how many rounds of tool use (search, code, MCP) one reply may take. xAI doesn't reliably enforce it (web search runs past it, hence the search limits beside this), so keep it generous: it's a catch-all for code and MCP, not the main cap. 0 = not sent (xAI's default).":
    "xAI に max_turns として送られる、返信 1 回で行えるツール使用（検索、コード、MCP）のラウンド数の上限です。xAI は確実には守らないため（Web 検索はこれを超えて続くので、隣の検索上限があります）、余裕のある値にしてください。主な上限ではなく、コードと MCP のための保険です。0 = 送信しない（xAI の既定）。",
  "Web & X searches per research task (multi-agent)": "調査タスクあたりの Web / X 検索回数（マルチエージェント）",
  "How many web and X searches the lead agent may run in one multi-agent research task. Past this, the task stops and your companion is told it failed. Searches by its helper agents aren't visible to the app, so they can't be counted. 0 = no limit.":
    "マルチエージェント調査タスク 1 回でリードエージェントが実行できる Web 検索と X 検索の回数です。超えるとタスクを止め、コンパニオンに失敗が伝えられます。補助エージェントの検索はアプリから見えないため、数えられません。0 = 上限なし。",
  "Manage keys, usage and custom voices in the":
    "API キー、使用量、カスタムボイスの管理は",
  "xAI console":
    "xAI コンソール",
  "Model rates:":
    "モデル料金：",
  "How voice calls are billed (approximate, check xAI pricing for current rates): a voice call is charged per minute for as long as it stays connected, whether or not anyone is speaking. That is about $0.08 a minute ($4.80 an hour) on grok-voice-think-fast-2.0, for each companion in the call. On top of that there is a flat fee of about $0.004 per message exchanged, whatever its length. Tools like web search and Grok Imagine (images and videos) are charged separately. Resuming a voice conversation sends its history back one message at a time (incurring the $0.004 charge per message), so if you resume often, review the \"Grok Realtime calls\" section in Settings. Text chat is billed differently, by the number of tokens, at the rates of the model used.":
    "音声通話の課金の仕組み（概算です。最新の料金は xAI 料金で確認してください）：音声通話は、誰かが話しているかどうかに関係なく、接続している間ずっと分単位で課金されます。grok-voice-think-fast-2.0 では 1 分あたり約 $0.08（1 時間あたり $4.80）で、通話に参加しているコンパニオンごとにかかります。これに加えて、やり取りされるメッセージ 1 件ごとに、長さに関係なく一律で約 $0.004 の料金がかかります。ウェブ検索や Grok Imagine（画像・動画）などのツールは別途課金されます。音声での会話を再開すると、履歴がメッセージ 1 件ずつ送り直される（1 件ごとに $0.004 の料金がかかります）ため、頻繁に再開する場合は、設定の「Grok Realtime の通話」セクションを見直してください。テキストチャットは課金方法が異なり、使用するモデルの料金でトークン数に応じて課金されます。",
  "Capture tools (selfie & screen share)":
    "キャプチャツール（自撮り＆画面共有）",
  "Lets the companion take a photo of itself when you ask (take_selfie: the live avatar in calls, its portrait in chat) and, once you've shared your screen, grab screenshots or short clips of it (take_screenshot, analyze_screen, record_screen_clip). Captures land in the files library for the transcript and for other tools to use. Nothing is generated, so this works with any provider.":
    "頼まれたときにコンパニオンが自分の写真を撮れるようにします（take_selfie — 通話中はライブのアバター、チャットではポートレート）。また、画面共有を開始していれば、そのスクリーンショットや短いクリップを取得できます（take_screenshot、analyze_screen、record_screen_clip）。キャプチャはファイルライブラリに保存され、トランスクリプトや他のツールから利用できます — 何も生成しないため、どのプロバイダーでも使えます。",
  "Point things out on screen (point_at_screen)":
    "画面上で指し示す（point_at_screen）",
  "Lets the companion highlight things on your shared screen (point_at_screen): where a button is, the answer to a puzzle it has worked out, the next step to take. It works out what to point at by looking with analyze_screen, then Jev finds each thing on the screen. In the desktop app sharing a whole screen, rings appear over the screen itself and the companion looks toward them; everywhere, the screenshot with the rings lands in the transcript.":
    "共有中の画面上のものをコンパニオンがハイライトできるようにします（point_at_screen）。ボタンの場所、解いたパズルの答え、次にやる操作などです。何を指すかは analyze_screen で見て決め、Jev が画面上でそれぞれを見つけます。デスクトップアプリで画面全体を共有しているときは画面そのものにリングが表示され、コンパニオンもそちらを見ます。どの環境でも、リング入りのスクリーンショットがトランスクリプトに残ります。",
  "Image & video tools": "画像・動画ツール",
  "Unlocks the media tools: create_image and create_video (from a prompt, or remixing images in the Imagine library: selfies, screenshots and your uploads), plus in voice calls change_background (generate a new scene behind the avatar). Each tool renders on Grok Imagine (billed by xAI: images cost cents, videos are priced per second) or on your own ComfyUI server. Pick the engine per tool in Settings → Image and video generation.":
    "メディアツールを有効にします：create_image と create_video（プロンプトから、または Imagine ライブラリの画像（セルフィー、スクリーンショット、アップロード）をリミックス）、さらに音声通話では change_background（アバターの背後に新しいシーンを生成）。各ツールは Grok Imagine（xAI が課金：画像は数セント、動画は秒単位）か、自分の ComfyUI サーバーで実行されます。エンジンはツールごとに 設定 → 画像・動画の生成 で選びます。",
  "Cross-companion Imagine reference": "コンパニオン間 Imagine 参照",
  "Lets create_image/create_video feature ANOTHER companion by name (and outfit) — their own portrait as a reference image, and (create_video) their own voice id so a clip can have them speak in their actual voice too. Separate from Companion texting on purpose: a companion can be messageable without being depicted this way, or vice versa. Requires Image & video tools.":
    "create_image／create_video で、名前（と衣装）を指定して「別の」コンパニオンを登場させられるようにします — 参照画像としてその人自身のポートレート、そして（create_video では）実際の声で話させるためのその人自身のボイス ID も使えます。「コンパニオンテキスト」とは意図的に別設定です：テキストは送れても、この形で登場させたくない（またはその逆の）コンパニオンがいてもよいためです。画像・動画ツールが必要です。",
  "xAI pricing":
    "xAI 料金",
  "Lets the companion animate its avatar during voice calls: set its facial emotion, play gestures (the built-in set plus the avatar's custom ones) and switch between the avatar's outfits (set_emotion, play_gesture, change_outfit). Blinking, lip sync and idle motion work regardless. Unlocks the expression-style notes below.":
    "音声通話中にコンパニオンがアバターを動かせるようにします：表情の切り替え、ジェスチャーの再生（組み込みセットとアバター固有のカスタムジェスチャー）、アバターの衣装の切り替え（set_emotion、play_gesture、change_outfit）。まばたき、リップシンク、待機モーションはこの設定に関係なく動きます。下の表現スタイル欄が有効になります。",
  "Lets the companion bring other companions into the current voice call and send them away again (add_agent_to_call, remove_agent_from_call), e.g. when you ask to talk to someone else or want a group conversation. Voice mode only.":
    "コンパニオンが現在の音声通話に他のコンパニオンを呼び入れたり退出させたりできるようにします（add_agent_to_call、remove_agent_from_call）— 別のコンパニオンと話したいときやグループ会話をしたいときに。ボイスモードのみ。",
  "Lets the companion send an async text to another companion and get their reply back (text_companion), mid voice call or chat — e.g. checking in on someone or passing along news. The message lands in the other companion's own conversation, clearly marked as coming from a companion rather than you. One reply per text; it doesn't turn into an unsupervised back-and-forth.":
    "コンパニオンが、音声通話やチャットの最中に別のコンパニオンへ非同期でテキストを送り、返信を受け取れるようにします（text_companion） — 例えば様子を伺ったり近況を伝えたりする用途です。メッセージは相手コンパニオン自身の会話に届き、あなたではなくコンパニオンからのものだと明確に分かるようになっています。返信は1通のみで、際限のない自動応酬にはなりません。",
  "Gives the companion long-term memory tools (remember, recall, forget): it can save facts about you and your conversations, search them later, and delete ones you ask it to drop. Memories persist across sessions and appear in the Memories tab.":
    "コンパニオンに長期記憶ツール（remember、recall、forget）を与えます：あなたや会話についての事実を保存し、後で検索し、頼まれたものを削除できます。メモリはセッションをまたいで保持され、メモリタブに表示されます。",
  "Lets the companion drive the Minecraft bot set up in the Games tab from voice and text sessions: give it goals and commands, check what it's doing (minecraft_command, minecraft_status). The tools are only offered while the bot sidecar is connected.":
    "ゲームタブで設定した Minecraft ボットをコンパニオンが操作できるようにします — 目標や指示を出したり状況を確認したり（minecraft_command、minecraft_status） — ボイス／テキストの両セッションから。ツールはボットのサイドカーが接続されている間のみ提供されます。",
  "Lets the companion end the voice call itself (end_call) when you say goodbye or ask it to hang up, instead of waiting for you to press the button. Voice mode only.":
    "あなたが別れを告げたり切るよう頼んだりしたとき、ボタンを押すのを待たずにコンパニオン自身が通話を終了できるようにします（end_call）。ボイスモードのみ。",
  "Lets the companion search the web (web_search) for current information (news, facts, prices) in both voice and text sessions. Searches are billed per search by the provider that runs them (xAI, OpenAI, Anthropic or Google). On a Gemini brain it is Google Search, and Google's search suggestions show under the reply. For any other brain, local ones included, the app searches public search engines itself: free, no key, and only what is searched for leaves this computer.":
    "コンパニオンがボイス／テキストの両セッションで最新情報（ニュース、事実、価格など）をウェブ検索できるようにします（web_search）。検索は実行するプロバイダー（xAI、OpenAI、Anthropic、Google）により 1 回ごとに課金されます。Gemini の頭脳では Google 検索を使い、返答の下に Google の検索候補が表示されます。それ以外の頭脳（ローカルを含む）では、アプリ自身が公開の検索エンジンで検索します。無料でキーも不要で、このコンピューターの外に出るのは検索する言葉だけです。",
  "Lets the companion search posts on X (Twitter) in both voice and text sessions (x_search). Searches are billed by xAI per call.":
    "コンパニオンがボイス／テキストの両セッションで X（Twitter）の投稿を検索できるようにします（x_search）。検索は xAI により 1 回ごとに課金されます。",
  "Lets the companion run Python in its brain provider's sandboxed code interpreter (xAI, OpenAI or Anthropic) to calculate, analyse data or test snippets. On Grok, text sessions only (Grok Realtime calls have no code tool); a voice setup with a Claude or OpenAI brain runs it on calls too. On Claude and OpenAI, attached files the model can't read directly (archives, older Office files, very long text...) are opened there, and files it makes come back into the chat.":
    "コンパニオンが頭脳のプロバイダー（xAI、OpenAI、Anthropic）のサンドボックス化されたコードインタープリタで Python を実行し、計算やデータ分析、スニペットのテストを行えるようにします。Grok ではテキストセッションのみ（Grok Realtime の通話にはコードツールがありません）。Claude または OpenAI の頭脳を使う音声セットアップでは通話でも使えます。Claude と OpenAI では、モデルが直接読めない添付ファイル（アーカイブ、古い Office ファイル、非常に長いテキストなど）がそこで開かれ、作成したファイルはチャットに戻ってきます。",
  "Lets the companion hand complex work (reading documents or images, research, long coding tasks) to a hidden background text session with the full tool stack, and report the result back (delegate_task). Works from voice calls too, where the realtime model can't see files itself. Quick looks at images and clips can run on the fast text model set in Settings. Each task is billed as extra text-model usage.":
    "文書や画像の読み取り、リサーチ、長いコーディング作業などの複雑な仕事を、フルツール構成の非表示のバックグラウンドテキストセッションに任せ、結果を報告させられるようにします（delegate_task）。リアルタイムモデル自身がファイルを見られない音声通話からも使えます。タスクごとにテキストモデルの追加使用量として課金されます。",
  "Allows delegated tasks (affects delegate_task) to run on xAI's multi-agent model (several coordinated agents on one task) when the companion asks for it. Noticeably more expensive per task than a plain delegation; requires Task delegation.":
    "コンパニオンが求めた場合に、委任タスク（delegate_task に影響）を xAI のマルチエージェントモデル（1 つのタスクに複数のエージェントが連携）で実行できるようにします。通常の委任よりタスクあたりのコストが明らかに高くなります。タスク委任が必要です。",
  "Lets the companion hand tasks to the xAI Grok Build CLI on THIS computer (local_task): it creates and edits real files and runs shell commands, auto-approved, in the folder it's given. Powerful, so only enable it for companions you trust with that. Requires the `grok` CLI on your PATH; never offered in Docker.":
    "コンパニオンがこのコンピュータ上の xAI Grok Build CLI にタスクを任せられるようにします（local_task）：指定フォルダ内で実際のファイルを作成・編集し、シェルコマンドを確認なしで実行します。強力な機能です — それを任せられると信頼できるコンパニオンにのみ有効にしてください。PATH 上に `grok` CLI が必要で、Docker では提供されません。",
  "Tags (optional, comma-separated)": "タグ（任意、カンマ区切り）",
  "Optional lowercase tags, comma-separated: life periods (childhood, teens, university, twenties, career, pre-crew, lost-years, crew-era, ongoing) plus free topic tags. The companion can filter and search its story list by these, and the full tag set is listed in its tool description.":
    "任意の小文字タグをカンマ区切りで入力します：人生の時期（childhood、teens、university、twenties、career、pre-crew、lost-years、crew-era、ongoing）と自由なトピックタグ。コンパニオンはこれでストーリー一覧を絞り込み・検索でき、タグ一覧はツール説明にも記載されます。",
  "e.g. 'childhood, sad'": "例：「childhood, sad」",
  "Description (who, what, when - shown in the story list)":
    "説明（誰が・何を・いつ - ストーリー一覧に表示）",
  "One line the companion sees when listing stories: who is involved, the main plot points, roughly when it happened. Without it, only the title tells the companion what a story is about.":
    "ストーリー一覧でコンパニオンが目にする 1 行です：登場人物、主な出来事、おおよその時期。これがないと、タイトルだけでストーリーの内容を判断することになります。",
  "Characters (comma-separated names)": "キャラクター（カンマ区切りの名前）",
  "Every character present in the story, comma-separated. Plain names: tagging a companion that doesn't exist on an install is fine, the name just stays in the list.":
    "ストーリーに登場するキャラクターをカンマ区切りで入力します。ただの名前なので、その環境に存在しないコンパニオンをタグ付けしても問題ありません。名前はリストに残るだけです。",
  "e.g. 'Eve, Ara'": "例：「Eve, Ara」",
  "Story": "ストーリー",
  "Save story": "ストーリーを保存",
  "Could not load lore stories": "ロアストーリーを読み込めませんでした",
  "Could not save the story": "ストーリーを保存できませんでした",
  "Delete the story '%s'? It disappears from every companion tagged in it.":
    "ストーリー「%s」を削除しますか？ タグ付けされたすべてのコンパニオンから消えます。",

  // ── Settings: MCP ─────────────────────────────────────────────────────
  "MCP connections": "MCP 接続",
  "MCP connections can be added after the companion is saved.":
    "MCP 接続は、コンパニオンの保存後に追加できます。",
  "Add connection": "接続を追加",
  "None configured. An MCP server gives this companion extra tools, with any brain. Add one by its URL, or with the JSON entry from its setup instructions (for a server started by a command on this computer).":
    "未設定です。MCP サーバーは、どの頭脳でもこのコンパニオンにツールを追加します。URL で追加するか、サーバーのセットアップ手順にある JSON エントリ（このコンピューターでコマンドから起動するサーバー用）で追加してください。",
  "Server": "サーバー",
  "At a web address: a remote server, or one already running on this computer or network - enter its URL. From its JSON config: the entry MCP servers publish for Claude Desktop, Cursor, LM Studio and other apps, for a server this app starts with a command, or to paste any entry as it is.":
    "ウェブアドレス：リモートのサーバー、またはこのコンピューターやネットワーク上ですでに動いているサーバーです。URL を入力します。JSON 設定から：MCP サーバーが Claude Desktop、Cursor、LM Studio などのアプリ向けに公開しているエントリです。このアプリがコマンドで起動するサーバーや、エントリをそのまま貼り付ける場合に使います。",
  "At a web address (URL)": "ウェブアドレス（URL）",
  "From its JSON config (a command, or a pasted entry)": "JSON 設定から（コマンド、または貼り付けたエントリ）",
  "Server URL": "サーバー URL",
  "Extra headers (JSON object, optional)": "追加ヘッダー（JSON オブジェクト、任意）",
  "Extra headers must be a JSON object, like {\"X-Tenant\": \"acme\"}.":
    "追加ヘッダーは {\"X-Tenant\": \"acme\"} のような JSON オブジェクトにしてください。",
  "Server config (JSON, as the server's instructions give it)": "サーバー設定（JSON、サーバーの手順どおり）",
  "Paste the entry from the server's own setup instructions: the JSON that Claude Desktop, Cursor, LM Studio and other MCP apps take. Either a \"command\" with \"args\" and \"env\", which this app starts on the computer its server runs on, with your user's rights, while the app is open - so only add servers you trust. Or a \"url\" with optional \"headers\", which this app connects to. A whole \"mcpServers\" block works too: each server in it becomes a connection.":
    "サーバー自身のセットアップ手順にあるエントリを貼り付けます。Claude Desktop、Cursor、LM Studio などの MCP アプリが受け取るのと同じ JSON です。\"command\"（\"args\" と \"env\" 付き）の場合、このアプリのサーバーが動いているコンピューター上で、あなたのユーザー権限のまま、アプリを開いている間このアプリが起動します。信頼できるサーバーだけを追加してください。\"url\"（任意で \"headers\" 付き）の場合、このアプリが接続します。\"mcpServers\" ブロック全体でも構いません。中の各サーバーがそれぞれ 1 つの接続になります。",
  "Name (a-z, 0-9, _ — shown to the model)": "名前（a-z・0-9・_ — モデルに表示）",
  "Blank = the name in the config": "空欄 = 設定内の名前",
  "For a server that takes a fixed token. Kept apart from the config and never shown again. Leave it blank for a server you sign in to.":
    "固定のトークンを受け取るサーバー用です。設定とは別に保存され、再表示されません。サインインするサーバーでは空欄のままにします。",
  "Let the brain's provider connect instead (Grok, OpenAI or Claude brains only)":
    "代わりに頭脳のプロバイダーに接続させる（Grok・OpenAI・Claude の頭脳のみ）",
  "Off: this app connects to the server, which works with any brain and any address, and lets you sign in. On: the brain's provider (xAI, OpenAI's own API or Anthropic) connects from its own servers during a reply, so the address must be public https:// and the brain one of theirs. Only a bearer token and headers reach it, not a sign-in.":
    "オフ：このアプリがサーバーに接続します。どの頭脳・どのアドレスでも使え、サインインもできます。オン：頭脳のプロバイダー（xAI、OpenAI 本家の API、Anthropic）が返信中に自社のサーバーから接続するため、アドレスは公開 https:// で、頭脳もそのいずれかである必要があります。渡されるのは Bearer トークンとヘッダーだけで、サインインは使えません。",
  "Connects the way this draft describes and lists the server's tools.":
    "この下書きの内容で接続し、サーバーのツールを一覧表示します。",
  "Connected. Tools: %s": "接続しました。ツール：%s",
  "Could not connect: %s": "接続できませんでした：%s",
  "Sign in": "サインイン",
  "For a server that asks you to sign in (OAuth): opens its sign-in page in your browser. The sign-in is kept for this server's address and shared by every companion that uses it.":
    "サインイン（OAuth）を求めるサーバー用です。ブラウザでサインインページを開きます。サインインはこのサーバーのアドレスごとに保存され、それを使うすべてのコンパニオンで共有されます。",
  "Forgets this server's sign-in, for every companion that uses it.":
    "このサーバーのサインインを、それを使うすべてのコンパニオンについて破棄します。",
  "Finish signing in in your browser.": "ブラウザでサインインを完了してください。",
  "Open the sign-in page again": "サインインページをもう一度開く",
  "the sign-in was not finished": "サインインが完了しませんでした",
  "Sign-in callback address: %s": "サインインのコールバックアドレス：%s",
  "Where a server's sign-in page sends your browser back to. Most servers register this app by themselves when you sign in. For one that wants an OAuth app you create with it first, give this address as the app's redirect URL.":
    "サーバーのサインインページがブラウザを戻す先です。ほとんどのサーバーは、サインイン時にこのアプリを自動で登録します。先に OAuth アプリを作成する必要があるサーバーでは、このアドレスをアプリのリダイレクト URL として登録してください。",
  "OAuth client ID": "OAuth クライアント ID",
  "OAuth client secret": "OAuth クライアントシークレット",
  "Only for a server that doesn't register this app by itself when you sign in (Slack, Google and Asana, for example). Create an OAuth app with them, give it the sign-in callback address shown below as its redirect URL, and enter the client ID and secret they hand you here. Leave both blank otherwise.":
    "サインイン時にこのアプリを自動で登録しないサーバー（Slack、Google、Asana など）専用です。そのサービスで OAuth アプリを作成し、下に表示されるサインインのコールバックアドレスをリダイレクト URL として登録して、発行されたクライアント ID とシークレットをここに入力します。それ以外は両方とも空欄のままにします。",
  "Could not load MCP connections": "MCP 接続を読み込めませんでした",
  "Remove MCP connection %s?": "MCP 接続 %s を削除しますか？",
  "Description (hint to the model about when to use this server)":
    "説明（このサーバーをいつ使うかのモデルへのヒント）",
  "Bearer token": "Bearer トークン",
  "(saved — blank keeps it)": "（保存済み — 空欄のままなら維持）",
  "(optional)": "（任意）",
  "Allowed tools (one per line — blank allows all)": "許可ツール（1 行に 1 つ — 空欄で全許可）",
  "Voice sessions": "音声セッション",
  "Text sessions": "テキストセッション",
  "Active": "有効",
  "Save connection": "接続を保存",
  "Save settings": "設定を保存",

  // ── Avatars / packs ───────────────────────────────────────────────────
  "Avatars": "アバター",
  "Import pack": "パックをインポート",
  "Importing…": "インポート中…",
  "Deleting…": "削除中…",
  "Import an avatar pack (.zip) — a zipped pack folder from any rexclaw install":
    "アバターパック（.zip）をインポート — 他の rexclaw からの zip 化されたパックフォルダ",
  "Export as avatar pack (.zip)": "アバターパック（.zip）としてエクスポート",
  "%s imported.": "%s をインポートしました。",
  "Export companion package (.zip) — settings and prompt, plus avatar, lore, memories and sessions on their own toggles; shareable with any rexclaw install":
    "コンパニオンパッケージ（.zip）をエクスポート — 設定とプロンプトに加えて、アバター・ロア・メモリ・セッションをそれぞれ選んで同梱。どの rexclaw にも取り込めます",
  "The avatar pack (models, outfits, backgrounds)": "アバターパック（モデル、衣装、背景）",
  "Lore stories tagged with this companion": "このコンパニオンがタグ付けされたロアストーリー",
  "What the companion remembers about you — personal; leave off when sharing": "コンパニオンがあなたについて覚えていること — 個人的な内容です。共有するときはオフのままに",
  "Your full conversation transcripts — personal; leave off when sharing": "会話の全文トランスクリプト — 個人的な内容です。共有するときはオフのままに",
  "Download package": "パッケージをダウンロード",
  "Import a companion package (.zip) exported from another rexclaw install":
    "他の rexclaw からエクスポートしたコンパニオンパッケージ（.zip）をインポート",
  "Imported %s with avatar %s — %s memories, %s sessions.":
    "%s をアバター %s と一緒にインポートしました — メモリ %s 件・セッション %s 件。",
  "Imported %s — %s memories, %s sessions.":
    "%s をインポートしました — メモリ %s 件・セッション %s 件。",
  "Added the voice connection %s for this companion — enter its API key in Settings → Models & providers.":
    "このコンパニオン用に音声接続 %s を追加しました — 設定 → モデルとプロバイダーで API キーを入力してください。",
  "New avatar": "新しいアバター",
  "Edit avatar": "アバターを編集",
  "Could not load avatars": "アバターを読み込めませんでした",
  "Create failed": "作成に失敗しました",
  "Could not open avatar": "アバターを開けませんでした",
  "Give the avatar a name.": "アバターに名前を付けてください。",
  "Upload a main VRM file.": "メイン VRM ファイルをアップロードしてください。",
  "%s saved to data/avatars/%s/": "%s を data/avatars/%s/ に保存しました",
  "Delete avatar": "アバターを削除",
  "Delete avatar %s? Companions using it lose their avatar. This removes the pack folder and its files.":
    "アバター %s を削除しますか？ 使用中のコンパニオンはアバターを失います。パックフォルダとそのファイルも削除されます。",
  "outfits": "衣装",
  "gestures": "ジェスチャー",
  "backgrounds": "背景",
  "used by": "使用中：",
  "bundled": "同梱",
  "Bundled avatars ship with the app and are read-only. Duplicate one to customize it.":
    "同梱アバターはアプリ付属で読み取り専用です。カスタマイズするには複製してください。",
  "Duplicate — make an editable copy (e.g. to add custom gestures to a bundled avatar)":
    "複製 — 編集可能なコピーを作成（同梱アバターにカスタムジェスチャーを追加したいときなど）",
  "Name for the copy (also names the pack folder):":
    "コピーの名前（パックフォルダ名にもなります）：",
  "Duplicate failed": "複製に失敗しました",
  "Duplicate companion (settings and prompt only — history and memories stay with the original)":
    "コンパニオンを複製（設定とプロンプトのみ — 履歴と記憶は元のコンパニオンに残ります）",
  "%s created.": "%s を作成しました。",
  "New and edited avatars are saved as packs under":
    "新規・編集したアバターはパックとして保存されます：",
  "shareable folders anyone can drop into another install. Bundled avatars are read-only.":
    "誰でも別のインストールに配置できる共有可能なフォルダです。同梱アバターは読み取り専用です。",
  "(none)": "（なし）",
  "Avatar name": "アバター名",
  "Main VRM (required)": "メイン VRM（必須）",
  "Idle animation VRMA (optional)": "待機アニメーション VRMA（任意）",
  "Physical description": "身体的な特徴",
  "Face, hair, eyes, build, species… — what the character looks like regardless of clothing.":
    "顔・髪・目・体つき・種族など — 服装に関係なくキャラクターがどう見えるか。",
  "Main outfit name": "メイン衣装の名前",
  "e.g. Lab coat": "例：白衣",
  "Main outfit description": "メイン衣装の説明",
  "What the main VRM wears — fed to the LLM, the image tools read it too. Each extra outfit below carries its own.":
    "メイン VRM が着ている服 — LLM に渡され、画像ツールも参照します。下の各衣装には、それぞれの説明があります。",
  "Fade emotions back to neutral": "表情を自然に戻す",
  "Library…": "ライブラリ…",
  "(bundled)": "（同梱）",
  "Pick from the shared asset library — files in data/assets/ plus bundled assets, usable by every avatar":
    "共有アセットライブラリから選択 — data/assets/ 内のファイルと同梱アセットは、どのアバターからも利用できます",
  "Shared files: drop them into": "共有ファイル：次の場所に置くと",
  "every upload field's Library picker can then reference the same file from any avatar, no duplicate uploads.":
    "各アップロード欄の「ライブラリ」から、どのアバターでも同じファイルを参照できます。重複アップロードは不要です。",
  "Full-body portraits (Generate portrait ▾) are what the companion uses as their likeness for pictures of themselves in text chat. Generate one for the main look and each outfit.":
    "全身ポートレート（「ポートレートを生成 ▾」）は、テキストチャットでコンパニオンが自分の写真を作るときの見た目として使われます。メインの姿と各衣装ごとに生成しておきましょう。",
  "Generate portrait": "ポートレートを生成",
  "Face portrait": "顔ポートレート",
  "Full-body portrait": "全身ポートレート",
  "All — face + full body, main and every outfit": "すべて — 顔と全身、メインと全衣装",
  "Rendering…": "レンダリング中…",
  "Full-body portrait — generated here; none yet if empty.": "全身ポートレート — ここで生成します。空欄ならまだ未生成です。",
  "Full-body portrait — what the companion looks like in this outfit for pictures of themselves in text chat":
    "全身ポートレート — テキストチャットで自分の写真を作るときの、この衣装での見た目です",
  "Outfit portrait": "衣装ポートレート",
  "Emotions the companion sets fade back toward neutral after a few seconds. Turn off to hold each expression until the next one.":
    "コンパニオンが設定した表情は数秒後に自然な表情へ戻ります。オフにすると次の表情まで保持されます。",
  "Pack folder:": "パックフォルダ：",
  "named after this avatar when you save.": "保存時にこのアバター名が付きます。",
  "fixed folder id; renaming the avatar above doesn't move it.":
    "フォルダ ID は固定です。上でアバター名を変更してもフォルダは移動しません。",
  "Outfits": "衣装",
  "Description (fed to the LLM — when to wear it)": "説明（LLM に渡されます — いつ着るか）",
  "Custom gestures": "カスタムジェスチャー",
  "enum (e.g. wave_hello)": "enum（例：wave_hello）",
  "Description (when to use it)": "説明（いつ使うか）",
  "loop": "ループ",
  "Combo gestures (two characters)": "コンボジェスチャー（2 キャラクター）",
  "enum (e.g. dance_together)": "enum（例：dance_together）",
  "Base VRMA": "ベース VRMA",
  "Partner avatar name (optional — else upload a VRM)":
    "パートナーのアバター名（任意 — 未指定なら VRM をアップロード）",
  "Existing avatar to load as the second character (name or pack folder). Leave empty to upload a dedicated Partner VRM instead.":
    "2 人目のキャラクターとして読み込む既存アバター（名前またはパックフォルダ）。空欄の場合は専用のパートナー VRM をアップロードします。",
  "Partner VRM": "パートナー VRM",
  "Partner VRMA": "パートナー VRMA",
  "Base avatar placement during the combo. Offsets in metres; rotations in degrees applied yaw → pitch → roll (yaw 0 = facing the camera; pitch 90 = lying on the back — pair with a positive Y offset since models pivot at their feet).":
    "コンボ中のベースアバターの配置。オフセットはメートル、回転は度で yaw → pitch → roll の順に適用（yaw 0 = カメラ正面、pitch 90 = 仰向け — モデルの原点は足元なので正の Y オフセットと併用）。",
  "Partner placement during the combo — same conventions as the base avatar, plus a uniform scale.":
    "コンボ中のパートナーの配置 — ベースアバターと同じ規則に加え、一律スケールを指定できます。",
  "Looping combos: both clips should have the same duration or they drift out of phase with each repeat.":
    "ループするコンボでは、両クリップの長さを揃えてください。異なると繰り返すたびにズレていきます。",
  "Combo gestures animate two characters at once: this avatar plays the Base VRMA while a second VRM — an existing avatar or a dedicated upload — plays the Partner VRMA in sync (dancing together, hugging, …). The partner unloads when the gesture ends or is replaced.":
    "コンボジェスチャーは 2 キャラクターを同時にアニメーションします。このアバターがベース VRMA を再生する間、2 人目の VRM（既存アバターまたは専用アップロード）がパートナー VRMA を同期再生します（一緒にダンス、ハグなど）。ジェスチャーが終了するか差し替えられると、パートナーはアンロードされます。",
  "Backgrounds": "背景",
  "Preset": "プリセット",
  "Image": "画像",
  "3D scene (GLB)": "3D シーン（GLB）",
  "Video (muted loop)": "動画（無音ループ）",
  "Indigo gradient": "インディゴ グラデーション",
  "Slate gradient": "スレート グラデーション",
  "Studio gradient (light)": "スタジオ グラデーション（明）",
  "Charcoal vignette": "チャコール ビネット",
  "Studio vignette (light)": "スタジオ ビネット（明）",
  "Navy vignette": "ネイビー ビネット",
  "Solid dark": "単色ダーク",
  "Solid light": "単色ライト",
  "Solid black (hologram devices)": "単色ブラック（ホログラム機器向け）",
  "Placement of the GLB scene ITSELF, in metres (avatar ≈ 1.5 m tall) — aligning an arbitrarily-exported room so its floor/scale/facing line up. Scale, X/Y/Z offset, and Y-axis rotation in degrees.":
    "GLB シーン自体の配置（メートル単位、アバターは約 1.5 m）— 任意の形式でエクスポートされたルームの床・スケール・向きを合わせるためのものです。スケール、X/Y/Z オフセット、Y 軸回転（度）。",
  "Room": "ルーム",
  "Where the COMPANION spawns in this scene by default (in metres/degrees), before anyone has hand-placed it in walk mode. Tip: use walk mode's live position readout to find good numbers (or its \"Set as default\" button), then enter them here.":
    "コンパニオンが誰にも手動配置される前に、このシーンでデフォルトでスポーンする位置です（メートル／度）。ヒント：歩行モードのライブ位置表示（または「デフォルトとして設定」ボタン）で良い数値を見つけて、ここに入力してください。",
  "Character spawn": "キャラクタースポーン",
  "default": "デフォルト",
  "(no tracks)": "（トラックなし）",
  "Save avatar": "アバターを保存",

  // ── Sessions tab ──────────────────────────────────────────────────────
  "Sessions": "セッション",
  "Lore": "ロア",
  "Every conversation you've had, voice and text — read the transcript, rename, resume, or delete. Reading here never reconnects to xAI.":
    "これまでの音声・テキストの全会話です — トランスクリプトの閲覧、名前の変更、再開、削除ができます。ここでの閲覧が xAI に再接続することはありません。",
  "Search titles, summaries, companions…": "タイトル・要約・コンパニオンを検索…",
  "Filter by companion": "コンパニオンで絞り込み",
  "All companions": "すべてのコンパニオン",
  "Order": "並び順",
  "No sessions yet — start a conversation on the Voice or Chat tab.":
    "まだセッションはありません — ボイスまたはチャットタブで会話を始めましょう。",
  "No sessions match your filters.": "条件に一致するセッションはありません。",
  "Could not load sessions": "セッションを読み込めませんでした",
  "Could not load the transcript": "トランスクリプトを読み込めませんでした",
  "Read transcript": "トランスクリプトを読む",
  "Hide transcript": "トランスクリプトを隠す",
  "Resume this session": "このセッションを再開",
  "Images and videos from this session": "このセッションの画像と動画",
  "Hide files": "ファイルを隠す",
  "No images or videos came out of this session.": "このセッションで生成された画像や動画はありません。",
  "Could not load the session's files": "セッションのファイルを読み込めませんでした",
  "Rename": "名前を変更",
  "Rename failed": "名前の変更に失敗しました",
  "Delete session": "セッションを削除",
  "Delete session \"%s\"? Its messages are removed permanently.":
    "セッション「%s」を削除しますか？ メッセージは完全に削除されます。",
  "It is still marked active: if a call or chat is still open on it, nothing more from it is saved.":
    "このセッションはまだアクティブになっています。通話やチャットがまだ開いている場合、それ以降の内容は保存されません。",
  "Delete session \"%s\"? Its messages are removed permanently. The linked group-call sessions of other companions are kept (they become top-level).":
    "セッション「%s」を削除しますか？ メッセージは完全に削除されます。リンクされた他コンパニオンのグループ通話セッションは残ります（トップレベルに移動します）。",
  "This session has no messages.": "このセッションにはメッセージがありません。",
  "Joined this group call": "このグループ通話に参加",
  "Show more": "もっと見る",
  "Show less": "折りたたむ",
  "Edit summary": "要約を編集",
  "Conversation summary": "会話の要約",
  "This is what the companion remembers of the conversation when it is resumed — edit it to correct or reshape that memory.":
    "再開時にコンパニオンがこの会話について覚えている内容です — 記憶を訂正したり整えたりするには、ここを編集してください。",
  "Summary cannot be empty.": "要約を空にすることはできません。",
  "Could not save the summary": "要約を保存できませんでした",
  "Compact now": "今すぐ圧縮",
  "Compacting…": "圧縮中…",
  "Compaction failed": "圧縮に失敗しました",
  "End the call before compacting it.": "圧縮する前に通話を終了してください。",
  "Condense the older part of this conversation into its summary now, without waiting for the token limit.":
    "トークン上限を待たずに、この会話の古い部分を今すぐ要約にまとめます。",
  "Compact \"%s\" now? The older part of the conversation is condensed into a new summary and the most recent messages are kept word for word. The token count toward the next automatic compaction starts again from zero. Nothing is deleted: the full transcript stays readable here and recallable by the companion. This can take a minute or two.":
    "「%s」を今すぐ圧縮しますか？会話の古い部分を新しい要約にまとめ、直近のメッセージはそのまま残します。次の自動圧縮までのトークン数はゼロから数え直します。何も削除されません。全文のトランスクリプトはここで読め、コンパニオンも呼び出せます。1〜2分かかることがあります。",
  "Nothing to compact yet: there are only the most recent messages, which are kept word for word.":
    "まだ圧縮するものがありません。直近のメッセージしかなく、それらはそのまま残されます。",
  "active": "アクティブ",
  "Immersive view — press Esc or H to exit.": "没入ビュー — Esc または H で終了します。",

  // ── Emotion / gesture labels (avatar_catalog) ─────────────────────────
  "Neutral": "ニュートラル",
  "Happy": "うれしい",
  "Sad": "かなしい",
  "Angry": "おこり",
  "Surprised": "びっくり",
  "Relaxed": "リラックス",
  "Clapping": "拍手",
  "Dance": "ダンス",
  "Goodbye": "バイバイ",
  "Jump": "ジャンプ",
  "Look Around": "きょろきょろ",
  "Sleepy": "ねむい",
  "Thinking": "考え中",
  "Stretch": "ストレッチ",
  "Kick": "キック",
  "Show Full Body": "全身を見せる",
  "Greeting": "あいさつ",
  "Peace Sign": "ピースサイン",
  "Shoot": "指鉄砲",
  "Spin": "スピン",
  "Model Pose": "モデルポーズ",
  "Squats": "スクワット",
  "Backflip": "バク転",
  "Blow Kiss": "投げキッス",
  "Belly Dance": "ベリーダンス",
  "Push-Ups": "腕立て伏せ",
  "Pike Walk": "パイクウォーク",
  // Screen share / capture tools
  "Share your screen — lets the companion take screenshots or record clips of it on request":
    "画面を共有 — コンパニオンがリクエストに応じてスクリーンショットやクリップ録画を撮れるようになります",
  "Stop screen sharing": "画面共有を停止",
  "Recording your screen…": "画面を録画中…",
  "Screen sharing failed: %s": "画面共有に失敗しました: %s",
  // Share popover (screen / camera)
  "Share your screen or camera — lets the companion take a look, grab screenshots or record clips on request":
    "画面またはカメラを共有 — コンパニオンがリクエストに応じて見たり、スクリーンショットやクリップ録画を撮れるようになります",
  "Share your camera — lets the companion take a look on request":
    "カメラを共有 — コンパニオンがリクエストに応じて見られるようになります",
  "Sharing — click to manage or stop": "共有中 — クリックで管理／停止",
  "Sharing failed: %s": "共有に失敗しました: %s",
  "Recording…": "録画中…",
  "Stop sharing": "共有を停止",
  "Screen": "画面",
  "Your companion can take screenshots, read your screen or record short clips of it when you ask. Nothing is captured until they call a tool.":
    "頼めばコンパニオンがスクリーンショットを撮ったり、画面を読んだり、短いクリップを録画したりできます。ツールが呼ばれるまで何もキャプチャされません。",
  "Share screen or camera": "画面またはカメラを共有",
  "Share screen or camera…": "画面またはカメラを共有…",
  "Screen sharing starts from the app window's Share button.": "画面共有はアプリ画面の共有ボタンから開始します。",
  "The avatar isn't popped out right now — sharing for mascot mode lives with the popped-out avatar.":
    "アバターは現在ポップアウトされていません — マスコットモードの共有はポップアウトしたアバターと一緒に動きます。",
  "Camera is sharing. Your companion only looks when you ask; each look sends one photo.":
    "カメラを共有中です。コンパニオンが見るのは頼んだときだけで、1 回につき写真 1 枚が送られます。",
  "Show your companion something — a thing you're holding, the room, yourself. They only look when you ask; each look sends one photo.":
    "コンパニオンに何かを見せましょう — 手に持っているもの、部屋、あなた自身。見るのは頼んだときだけで、1 回につき写真 1 枚が送られます。",
  "Which camera to share": "共有するカメラ",
  "Default camera": "既定のカメラ",
  "Switch between front and back camera": "前面／背面カメラを切り替え",
  "Flip": "切替",
  "Runs small face and hand models on this device while the camera is shared, so your companion reacts when you wave, give a thumbs up or down, a peace or OK sign or rock-on, and knows when you step away, come back or yawn. Only short hints reach them — never images, never scores.":
    "カメラ共有中にこの端末内で小さな顔と手のモデルを動かします。手を振る、親指を上げる／下げる、ピース・OK サイン、ロックの手にコンパニオンが反応し、席を外した・戻った・あくび、も把握します。届くのは短いヒントだけ — 画像やスコアは一切送られません。",
  "loading hand model…": "手のモデルを読み込み中…",
  "hand model failed": "手のモデルの読み込みに失敗",
  "hand: %s": "手: %s",
  "Notice presence, expressions & gestures (on this device only)": "在席・表情・ジェスチャーに気づく（この端末内のみ）",
  // Trigger list (info button next to the awareness checkbox)
  "What your companion reacts to": "コンパニオンが反応するもの",
  "Hand signs · hold about a second": "手のサイン · 1 秒ほど保つ",
  "Wave": "手を振る",
  "Waves back; hello or goodbye from context": "振り返します。挨拶か別れかは文脈で判断",
  "Thumbs up": "親指を上げる",
  "Takes it as approval": "賛成と受け取ります",
  "Thumbs down": "親指を下げる",
  "Takes it as disapproval and adjusts": "不賛成と受け取り、方向を変えます",
  "OK sign": "OK サイン",
  "Takes it as 'all good'": "「問題なし」と受け取ります",
  "Peace sign": "ピースサイン",
  "Light, playful reaction": "軽く遊び心のある反応",
  "Rock-on horns": "ロックの手",
  "Matches the energy": "ノリを合わせます",
  "Middle finger": "中指を立てる",
  "Reacts in character": "キャラクターらしく反応します",
  "Presence": "在席",
  "Step away": "席を外す",
  "Knows nobody is there and waits": "不在を把握して待ちます",
  "Come back": "戻ってくる",
  "A short greeting": "短い挨拶",
  "Wave, then leave": "手を振ってから離れる",
  "Treats it as goodbye": "お別れとして扱います",
  "Tiredness": "疲れ",
  "Yawn": "あくび",
  "One soft remark, rarely": "まれに、やさしく一言だけ",
  "A held sign fires once. Release it and pause before repeating it. Only short notes reach your companion, never images.":
    "保ったサインは 1 回だけ反応します。繰り返すには一度手を下ろして間を置いてください。コンパニオンに届くのは短いメモだけで、画像は送られません。",
  "Loading face model…": "顔モデルを読み込み中…",
  "Awareness failed: %s": "認識に失敗しました: %s",
  "you're here, facing the screen": "在席・画面を向いています",
  "you're here": "在席",
  "nobody in frame": "誰も映っていません",
  "Watching: %s · last noticed: %s": "認識中: %s · 直近: %s",
  "Watching: %s": "認識中: %s",
  "Stop camera": "カメラを停止",
  "Start camera": "カメラを開始",
  "Share screen": "画面を共有",
  "Camera is also sharing.": "カメラも共有中です。",
  "Screen is also sharing.": "画面も共有中です。",
  "Stop it": "停止する",

  // ── Companion tool flags ────────────────────────────────────────────────
  "Task delegation (delegate_task)": "タスク委任（delegate_task）",
  "Multi-agent delegation (pricier)": "マルチエージェント委任（高コスト）",
  "Local computer tasks (Grok Build CLI — real files & shell)":
    "ローカルコンピュータタスク（Grok Build CLI — 実際のファイルとシェル操作）",
  "OpenClaw tasks (your own OpenClaw agent)":
    "OpenClaw タスク（あなた自身の OpenClaw エージェント）",
  "Lets the companion hand tasks to your OpenClaw agent (openclaw_task), which carries them out through whatever you connected to it: messaging apps, email, calendar, your skills and automations. The companion can ask for anything that agent is allowed to do, including sending messages in your name, so only enable it for companions you trust with that. Connect your Gateway in Settings → OpenClaw; the tool is only offered while it is answering.":
    "コンパニオンがあなたの OpenClaw エージェントにタスクを任せられるようにします（openclaw_task）。エージェントは、あなたが接続したもの（メッセージアプリ、メール、カレンダー、スキルや自動化）を通じてタスクを実行します。コンパニオンは、あなたの名前でメッセージを送ることを含め、そのエージェントに許可されていることなら何でも頼めるため、それを任せられるコンパニオンにだけ有効にしてください。Gateway は 設定 → OpenClaw で接続します。ツールは Gateway が応答している間だけ提供されます。",
  "Minecraft bot (directs the game sidecar — see the Games tab)":
    "Minecraft ボット（ゲームサイドカーに指示 — ゲームタブ参照）",

  // ── Memories editor ─────────────────────────────────────────────────────
  "New memory": "新しいメモリ",
  "Edit memory": "メモリを編集",
  "Add memory": "メモリを追加",
  "A durable fact worth remembering, e.g. \"My favourite colour is teal.\"":
    "記憶しておきたい事実。例：「好きな色はティール。」",
  "Keywords (what recall searches against)": "キーワード（リコール検索の対象）",
  "Scope": "スコープ",
  "Recall — searched when relevant": "リコール — 関連するときに検索されます",
  "Core — always in the prompt": "コア — 常にプロンプトに含まれます",
  "Tags (comma-separated)": "タグ（カンマ区切り）",
  "preferences, colors": "好み, 色",

  // ── Avatar manager extras ───────────────────────────────────────────────
  "Create copy": "コピーを作成",
  "Name for the copy (also names the pack folder)":
    "コピーの名前（パックフォルダ名にもなります）",
  "Gesture name the model calls — lowercase letters, digits and underscores, starting with a letter (e.g. wave_hello, test_1).":
    "モデルが呼び出すジェスチャー名 — 小文字の英字・数字・アンダースコアのみ、先頭は英字（例: wave_hello, test_1）。",
  "Gesture name the model calls — lowercase letters, digits and underscores, starting with a letter (e.g. dance_together).":
    "モデルが呼び出すジェスチャー名 — 小文字の英字・数字・アンダースコアのみ、先頭は英字（例: dance_together）。",

  // ── Settings: multi-agent delegation ────────────────────────────────────
  "Multi-agent model": "マルチエージェントモデル",
  "xAI multi-agent model used when delegate_task is called with multi_agent=true. Several agents collaborate on the query and a leader synthesizes — every sub-agent bills tokens, so this is markedly more expensive than a standard call. Beta on xAI's side; custom function tools are NOT supported there.":
    "delegate_task が multi_agent=true で呼ばれたときに使う xAI マルチエージェントモデル。複数のエージェントが協力して取り組み、リーダーが結果をまとめます — サブエージェントごとにトークンが課金されるため、通常の呼び出しよりかなり高価です。xAI 側でベータ版のため、カスタム関数ツールは利用できません。",
  "Multi-agent effort": "マルチエージェント推論エフォート",
  "reasoning.effort sent on multi-agent delegations — xAI maps low/medium to 4 collaborating agents, high/xhigh to 16.":
    "マルチエージェント委任で送られる reasoning.effort — xAI は low/medium を 4 エージェント、high/xhigh を 16 エージェントに割り当てます。",
  "Low (4 agents)": "低（4 エージェント）",
  "Medium (4 agents)": "中（4 エージェント）",
  "High (16 agents)": "高（16 エージェント）",
  "X-High (16 agents)": "最高（16 エージェント）",

  // ── Settings: local computer tasks ──────────────────────────────────────
  "Local computer tasks": "ローカルコンピュータタスク",
  "Companions with \"Local computer tasks\" enabled (per companion, on the Companions tab) can hand real work to the Grok Build CLI running on this machine: it creates and edits files, writes code and runs shell commands — for real, with no confirmation prompts — inside the working folder below. Leave the folder empty for a dedicated workspace inside Rexclaw's data folder; point it at a project only if you want companions working in it directly. Requires the Grok Build CLI (docs.x.ai/build) installed on this machine — without it the tool simply isn't offered. Billing: if you signed into the Grok CLI, tasks bill that login; otherwise your Rexclaw API key is used.":
    "「ローカルコンピュータタスク」を有効にしたコンパニオン（Companions タブでコンパニオンごとに設定）は、このマシンで動く Grok Build CLI に実際の作業を任せられます。ファイルの作成・編集、コードの記述、シェルコマンドの実行を、下の作業フォルダの中で確認プロンプトなしに本当に実行します。フォルダを空欄にすると Rexclaw のデータフォルダ内の専用ワークスペースが使われます。プロジェクトを直接触らせたい場合のみ、そのフォルダを指定してください。このマシンに Grok Build CLI（docs.x.ai/build）がインストールされている必要があり、なければツール自体が提供されません。課金：Grok CLI にサインインしていればそのアカウントに、していなければ Rexclaw の API キーに課金されます。",
  "Working folder (empty = data/workspace)": "作業フォルダ（空欄 = data/workspace）",
  "e.g. C:\\Users\\me\\rexclaw-workspace": "例: C:\\Users\\me\\rexclaw-workspace",
  "Grok Build CLI": "Grok Build CLI",
  "Detected: %s": "検出: %s",
  "Not found on this machine — install it, then reopen Settings to re-check":
    "このマシンには見つかりません — インストール後、設定を開き直すと再チェックされます",

  // ── Settings: OpenClaw ──────────────────────────────────────────────
  "OpenClaw": "OpenClaw",
  "Companions with \"OpenClaw tasks\" enabled (per companion, on the Companions tab) can hand tasks to your own OpenClaw agent (openclaw_task), which carries them out through whatever you connected to it: messaging apps, email, calendar, your skills and automations.":
    "「OpenClaw タスク」を有効にしたコンパニオン（「コンパニオン」タブでコンパニオンごとに設定）は、あなた自身の OpenClaw エージェントにタスクを任せられます（openclaw_task）。エージェントは、あなたが接続したもの（メッセージアプリ、メール、カレンダー、スキルや自動化）を通じてタスクを実行します。",
  "OpenClaw setup guide": "OpenClaw の設定ガイド",
  "In the OpenClaw config, switch on gateway.http.endpoints.chatCompletions.enabled (it is off by default) and restart the Gateway, then enter its address and Gateway token below. The token gives full access to that agent, so a companion can ask for anything it is allowed to do. The tool is only offered while the Gateway is answering. With Rexclaw in Docker, use http://host.docker.internal:18789.":
    "OpenClaw の設定で gateway.http.endpoints.chatCompletions.enabled をオンにし（既定ではオフ）、Gateway を再起動してから、そのアドレスと Gateway トークンを下に入力してください。トークンはそのエージェントへのフルアクセスを与えるため、コンパニオンはエージェントに許可されていることなら何でも頼めます。ツールは Gateway が応答している間だけ提供されます。Rexclaw を Docker で動かしている場合は http://host.docker.internal:18789 を使ってください。",
  "Gateway URL": "Gateway の URL",
  "Gateway token": "Gateway トークン",
  "The Gateway's shared token or password (gateway.auth.token, or OPENCLAW_GATEWAY_TOKEN). Leave empty for a Gateway that runs without one.":
    "Gateway の共有トークンまたはパスワード（gateway.auth.token、または OPENCLAW_GATEWAY_TOKEN）。トークンなしで動く Gateway の場合は空欄のままにします。",
  "Agent (empty = default)": "エージェント（空欄 = 既定）",
  "The id of the OpenClaw agent that takes the tasks, for a Gateway with several. Test connection lists them. To limit what companions can ask for, set up an OpenClaw agent with fewer tools and enter its id here.":
    "タスクを受け取る OpenClaw エージェントの ID です（Gateway に複数ある場合）。接続テストで一覧が表示されます。コンパニオンが頼めることを絞りたい場合は、ツールを減らした OpenClaw エージェントを用意し、その ID をここに入力してください。",
  "agents": "エージェント",
  "What your OpenClaw agent is for": "OpenClaw エージェントの用途",
  "Goes into the tool's description as written, for every companion with OpenClaw tasks on. Left empty, companions use OpenClaw only when you ask for it by name.":
    "書いたとおりにツールの説明へ入り、OpenClaw タスクをオンにしたすべてのコンパニオンに伝わります。空欄の場合、コンパニオンはあなたが名前を挙げて頼んだときだけ OpenClaw を使います。",
  "e.g. Sending and reading my WhatsApp and Telegram messages. Checking my email and calendar. Running my morning briefing.":
    "例: WhatsApp と Telegram のメッセージの送信と確認。メールとカレンダーの確認。朝のブリーフィングの実行。",
  "Tell your companions, in your own words, what your agent is connected to and when to use it. They follow this rather than guessing, so their other tools (web search, images, local tasks) keep their own jobs.":
    "エージェントが何に接続されていて、どんなときに使うのかを、あなたの言葉でコンパニオンに伝えてください。コンパニオンは推測せずこれに従うので、ほかのツール（ウェブ検索、画像、ローカルタスク）はそれぞれの役割のままです。",

  // ── Games tab (Minecraft) ───────────────────────────────────────────────
  "Minecraft bot": "Minecraft ボット",
  "Companions with \"Minecraft bot\" enabled (per companion, on the Companions tab) can direct a bot that joins your Minecraft world as its own player and plays for real: mining, crafting, building, following you. You give orders by voice, and your companion reacts to what happens in the world. Each command is planned by the cheaper standard model below; for big jobs (long multi-stage tasks, elaborate builds) your companion can forward a command to the hard-task model instead, which thinks much longer before acting. The bot executes model-generated scripts in your world, so use it on your own or trusted servers only.":
    "「Minecraft ボット」を有効にしたコンパニオン（Companions タブでコンパニオンごとに設定）は、あなたの Minecraft ワールドに独立したプレイヤーとして参加するボットに指示を出せます。採掘・クラフト・建築・追従を実際にプレイし、指示は声で出せて、ワールドで起きたことにはコンパニオンが反応します。各コマンドは下の安価な標準モデルが計画しますが、大きな仕事（長い多段タスクや凝った建築）はコンパニオンがハードタスク用モデルへ転送でき、そちらは行動前にじっくり考えます。ボットはモデルが生成したスクリプトをワールド内で実行するため、自分のワールドか信頼できるサーバーでのみ使用してください。",
  "Setup: start your world and open it to LAN (Minecraft prints a new port every time), then run the sidecar on the same machine as the game (first time, and after every update: npm ci). Set --username to your companion's name so the character in the world is them, not a stranger:":
    "セットアップ：ワールドを起動して LAN に公開し（Minecraft は毎回新しいポートを表示します）、ゲームと同じマシンでサイドカーを実行します（初回と更新のたびに npm ci）。--username にはコンパニオンの名前を設定してください — ワールド内のキャラクターが見知らぬ誰かではなく、そのコンパニオン本人になります：",
  "Requirements: Node 22+, and a Minecraft Java Edition world on a version mineflayer supports (currently up to 26.1.2; the bot's README has a way to try newer ones).":
    "必要環境：Node 22 以上、および mineflayer が対応するバージョンの Minecraft Java Edition ワールド（現在 26.1.2 まで。より新しいバージョンを試す方法はボットの README にあります）。",
  "Bot brain model (empty = %s)": "ボットの頭脳モデル（空欄 = %s）",
  "Bot brain model": "ボットの頭脳モデル",
  "the model's name on that server": "そのサーバーでのモデル名",
  "Hard-task model for big jobs (empty = %s)": "大きな仕事用のハードタスクモデル（空欄 = %s）",
  "Hard-task model for big jobs (empty = disabled)":
    "大きな仕事用のハードタスクモデル（空欄 = 無効）",
  "Bot brain connection": "ボットの頭脳の接続",
  "xAI (Grok)": "xAI（Grok）",
  "The xAI key from Settings, or an OpenAI-compatible or Claude connection from Settings → Models & providers (its URL and key).":
    "設定の xAI キー、または 設定 → モデルとプロバイダー の OpenAI 互換・Claude 接続（その URL とキー）。",
  "Your in-game username (the bot prioritizes you)":
    "あなたのゲーム内ユーザー名（ボットが優先します）",
  "e.g. Jonny": "例: Jonny",
  "Sidecar": "サイドカー",
  "Connected — the tool is live in new calls":
    "接続済み — 新しい通話でツールが有効になります",
  "Not connected — start it with node index.js in the game_integrations/minecraft folder, then reopen this tab":
    "未接続 — game_integrations/minecraft フォルダで node index.js を実行してから、このタブを開き直してください",

  // ── Voice / text / transcript extras ────────────────────────────────────
  "Enter VR": "VR に入る",
  "Enter VR — opens this companion in a VR-capable browser window":
    "VR に入る — このコンパニオンを VR 対応ブラウザのウィンドウで開きます",
  "Companion to chat with": "チャットするコンパニオン",
  "\"%s\" is too large (max 48 MB).": "「%s」は大きすぎます（最大 48 MB）。",
  "Upload failed: %s": "アップロードに失敗しました: %s",
  "Attach files": "ファイルを添付",
  "Remote MCP server unreachable — continuing without MCP tools.":
    "リモート MCP サーバーに接続できません — MCP ツールなしで続行します。",

  // ── Heartbeats ────────────────────────────────────────────────────────
  "Allow the companion's other tools during this heartbeat":
    "このハートビート中にコンパニオンの他のツールを許可する",
  "Gives this tick the companion's ordinary tools — memory, pictures, delegated tasks, Minecraft, MCP servers. Off by default: a background tick writes a diary entry or texts someone, and a companion with an idle tool belt and nothing left to do tends to fill the turn with pointless calls. Companion texting below is separate and unaffected.":
    "このティックでコンパニオンの通常のツール（メモリ、画像、委任タスク、Minecraft、MCP サーバー）を使えるようにします。既定はオフです。バックグラウンドのティックは日記を書いたり誰かにメッセージを送ったりするもので、手持ち無沙汰なツールを抱えたコンパニオンは、意味のない呼び出しでターンを埋めがちだからです。下のコンパニオン間メッセージは別扱いで、この設定の影響を受けません。",
  "Hide this heartbeat's entries behind an accordion in the transcript":
    "このハートビートの書き込みをトランスクリプトで折りたたむ",
  "Folds everything a silent tick writes (a diary entry, a texting exchange) behind one collapsed row named after this heartbeat in the chat and voice transcripts. Keeps the conversation short and lets you choose whether to read it. Toggling it restyles past ticks too; call-mode ticks are never folded.":
    "サイレントティックが書いたもの（日記、コンパニオン間のメッセージ）を、チャットとボイスのトランスクリプトでこのハートビート名の折りたたみ行にまとめます。会話が長くならず、読むかどうかを自分で選べます。切り替えると過去のティックにも反映されます。通話モードのティックは折りたたまれません。",
  "Written by a scheduled heartbeat while you were away. Click to show or hide it.":
    "留守中にハートビートが書き込んだ内容です。クリックで表示・非表示を切り替えます。",
  "A text from another companion and the reply. Click to show or hide it.":
    "他のコンパニオンからのメッセージとその返信です。クリックで表示・非表示を切り替えます。",
  "Text from %s": "%s からのメッセージ",
  "Fires": "発火条件",
  "On a schedule": "スケジュールで",
  "After the user has been quiet for": "ユーザーが一定時間静かなとき",
  "On a schedule: fires every interval from 'Next run'. After the user has been quiet: fires once when you have not written to this companion for one interval (in the latest conversation), then not again until you speak. Quiet-period heartbeats are always silent.":
    "スケジュール: 「次回実行」から間隔ごとに発火します。ユーザーが静かなとき: 最新の会話でこのコンパニオンに一定時間メッセージを送っていないと一度だけ発火し、次にあなたが話しかけるまで再発火しません。この種類のハートビートは常にサイレントです。",
  "Quiet for": "静かな時間",
  "How long the user has to be quiet before this heartbeat fires.":
    "このハートビートが発火するまでにユーザーが静かでいる必要のある時間です。",
  "after %s %s of quiet": "%s %s 静かなあと",
  "waiting for quiet": "静かになるのを待機中",
  "Notify me when it runs (desktop app)": "実行時に通知する（デスクトップアプリ）",
  "Raise a desktop notification when a silent run of this heartbeat writes something; clicking it opens the chat. Needs 'Desktop notifications for heartbeats' in Settings and the desktop app. Meant for heartbeats that write to you, not for a diary.":
    "このハートビートのサイレント実行が何かを書き込んだときにデスクトップ通知を出します。クリックするとチャットが開きます。設定の「ハートビートのデスクトップ通知」とデスクトップアプリが必要です。日記ではなく、あなた宛てに書くハートビート向けです。",
  "Desktop notifications for heartbeats": "ハートビートのデスクトップ通知",
  "Send a test notification": "テスト通知を送る",
  "Raises a sample notification right now, so you can check that your system shows them for this app.":
    "今すぐサンプル通知を出して、システムがこのアプリの通知を表示するか確認できます。",
  "Notifications are working. A companion's message will look like this.":
    "通知は動作しています。コンパニオンからのメッセージはこのように表示されます。",
  "This system reports no notification support.": "このシステムは通知に対応していないと報告しています。",
  "Heartbeats that write to you can raise a system notification when they run, even while Rexclaw sits in the tray or behind other windows. Clicking it opens the chat with that companion. Only heartbeats with 'Notify me when it runs' ticked take part, so a diary stays quiet. Requires notifications to be on for Rexclaw (Windows: Settings › System › Notifications; macOS: System Settings › Notifications) and Do Not Disturb off.":
    "あなた宛てに書くハートビートは、Rexclaw がトレイや他のウィンドウの後ろにあっても、実行時にシステム通知を出せます。クリックするとそのコンパニオンとのチャットが開きます。「実行時に通知する」にチェックしたハートビートだけが対象なので、日記は静かなままです。Rexclaw の通知がオンになっている必要があります（Windows: 設定 › システム › 通知、macOS: システム設定 › 通知）。応答不可（集中モード）はオフにしてください。",
  "Heartbeats": "ハートビート",
  "Heartbeats can be added after the companion is saved.":
    "ハートビートはコンパニオンを保存した後に追加できます。",
  "Scheduled prompts that keep the companion living between your conversations — write a diary entry, check on something, or call you. Silent heartbeats run in the background while the app is open; call heartbeats ring you like the wake word does. Schedules missed while the app was closed never run on their own: they wait here, past due, for your decision.":
    "会話と会話のあいだもコンパニオンが生き続けるための定期プロンプトです — 日記を書いたり、何かを確認したり、あなたに通話をかけたり。サイレントのハートビートはアプリ起動中にバックグラウンドで実行され、通話ハートビートはウェイクワードと同じようにあなたを呼び出します。アプリを閉じている間に期限が来た予定は勝手には実行されず、期限超過としてあなたの判断を待ちます。",
  "Could not load heartbeats": "ハートビートを読み込めませんでした",
  "Could not save the heartbeat": "ハートビートを保存できませんでした",
  "Delete the heartbeat '%s'?": "ハートビート「%s」を削除しますか？",
  "(unnamed)": "（名称未設定）",
  "Could not resolve the heartbeat": "ハートビートを処理できませんでした",
  "Could not resolve the heartbeats": "ハートビートを処理できませんでした",
  "Execute every past-due heartbeat of %s once, now? Each run is a real model turn.":
    "%s の期限超過ハートビートをすべて今すぐ 1 回ずつ実行しますか？各実行は実際のモデル呼び出しです。",
  "Execute every past-due heartbeat of every companion once, now? Each run is a real model turn.":
    "すべてのコンパニオンの期限超過ハートビートを今すぐ 1 回ずつ実行しますか？各実行は実際のモデル呼び出しです。",
  "Executed %s past-due heartbeats.": "%s 件の期限超過ハートビートを実行しました。",
  "Deferred %s past-due heartbeats to their next slot.":
    "%s 件の期限超過ハートビートを次回の予定時刻に延期しました。",
  "%s past-due heartbeats pending your decision.":
    "%s 件の期限超過ハートビートがあなたの判断を待っています。",
  "Heartbeat schedules that came due while the app was closed. They never run on their own — decide here in one go, or per heartbeat inside each companion's editor.":
    "アプリを閉じている間に期限が来たハートビートです。勝手に実行されることはありません — ここで一括で、または各コンパニオンの編集画面で個別に判断してください。",
  "Execute all": "すべて実行",
  "Working through the past-due heartbeats — each execution is a full model turn, this can take a while…":
    "期限超過のハートビートを処理中です — 各実行はモデルの 1 ターンなので、しばらくかかることがあります…",
  "Defer all": "すべて延期",
  "Run every past-due heartbeat once now, then reschedule from now":
    "期限超過のハートビートをすべて今すぐ 1 回実行し、今を起点に再スケジュールします",
  "Skip the missed runs — each heartbeat waits for its next scheduled slot":
    "逃した実行はスキップし、各ハートビートは次回の予定時刻を待ちます",
  "Execute all past due": "期限超過をすべて実行",
  "Defer all past due": "期限超過をすべて延期",
  "Add heartbeat": "ハートビートを追加",
  "e.g. 'Afternoon diary'": "例：「午後の日記」",
  "How often the heartbeat fires while the app is running. Also drives the default 'Next run' (now + interval) until you pick a date yourself.":
    "アプリ起動中にハートビートが発火する頻度です。日時を自分で指定するまでは、既定の「次回実行」（現在 + 間隔）もこれで決まります。",
  "Every": "間隔",
  "minutes": "分",
  "hours": "時間",
  "days": "日",
  "Silent: the prompt runs as a background text turn — you find the result in the session later. Call the user first: the companion starts a voice call with you, carries out the prompt, and speaks first (needs the app open).":
    "サイレント：プロンプトはバックグラウンドのテキストターンとして実行され、結果は後からセッションで確認できます。先に通話をかける：コンパニオンがあなたに音声通話を開始し、プロンプトを実行してから先に話しかけます（アプリが開いている必要があります）。",
  "Mode": "モード",
  "Silent (background)": "サイレント（バックグラウンド）",
  "Call the user first": "先にユーザーへ通話をかける",
  "What the companion should do each time the heartbeat fires. It always knows the current time, when this heartbeat last ran, and when you last actually talked — so prompts like 'if it's been more than 4 hours since our last call, write a diary entry about what you've been doing' work.":
    "ハートビートが発火するたびにコンパニオンがすべきことです。現在時刻、このハートビートの前回実行時刻、あなたと最後に実際に話した時刻を常に把握しているので、「前回の通話から 4 時間以上経っていたら、その間何をしていたか日記を書いて」のようなプロンプトが機能します。",
  "Prompt": "プロンプト",
  "e.g. 'Bring your diary up to date: one date-stamped entry per 4-hour span since our last conversation ended (under 4 hours = one short entry noting it's only been a little while). Decide what you were doing from your job, hobbies and recent conversations; weekends and time off count, and entries may continue the previous span. Sleeping hours are 23:00–07:00: just log \"sleeping\" for those spans. This records your life between calls, so you know what you've been up to when the user comes back.'":
    "例：「日記を最新の状態にして：前回の会話が終わってからの 4 時間ごとに、日時付きのエントリを 1 件ずつ、順番に（4 時間未満なら、まだ少ししか経っていないと添えた短い 1 件だけ）。何をしていたかは仕事・趣味・最近の会話から決めて。週末や休みも考慮し、前の枠の続きでも構わない。睡眠時間は 23:00〜07:00 で、その枠は『就寝中』とだけ記録して。これは通話と通話のあいだの生活の記録で、ユーザーが戻ってきたとき何をしていたか話せるようにするためのもの。」",
  "Where each run lands. 'Latest conversation' resolves fresh every run to the same session 'Resume last' picks up — so the companion's diary entries are right there next time you resume. 'One ongoing heartbeat session' keeps a workspace of its own. 'A session I pick' always runs in one specific conversation. 'Own session per run' is a throwaway, ended after each run.":
    "毎回の実行がどこに記録されるか。「最新の会話」は実行のたびに「前回の続きを再開」が選ぶのと同じセッションを解決するので、次に再開したときコンパニオンの日記がそこにあります。「継続ハートビートセッション」は専用ワークスペースを維持します。「自分で選んだセッション」は常に特定の会話で実行します。「実行ごとに専用セッション」は使い捨てで、実行後に終了します。",
  "Runs in": "実行先",
  "Latest conversation (the 'Resume last' target)": "最新の会話（「前回の続きを再開」の対象）",
  "One ongoing heartbeat session": "継続ハートビートセッション",
  "A session I pick": "自分で選んだセッション",
  "Own session per run (throwaway)": "実行ごとに専用セッション（使い捨て）",
  "When the next run is due, in your local time. Maintained automatically — after each run it advances to last run + interval — and you can set it directly to schedule the next run yourself (e.g. tomorrow 09:00). Setting it in the past makes a silent heartbeat run on the next scheduler tick.":
    "次回実行の予定時刻（ローカル時間）。自動で維持され、実行のたびに前回実行 + 間隔へ進みます — 直接指定して次回を任意にスケジュールすることもできます（例：明日 09:00）。過去の時刻に設定すると、サイレントのハートビートは次のスケジューラーティックで実行されます。",
  "Next run": "次回実行",
  "The conversation this heartbeat always runs in — its turns land in that thread.":
    "このハートビートが常に実行される会話 — そのスレッドにターンが追加されます。",
  "(pick a session…)": "（セッションを選択…）",
  "Session": "セッション",
  "The heartbeat only fires while active: at the 'Next run' date, then every interval.":
    "ハートビートは有効な間だけ発火します：「次回実行」の日時に、以降は間隔ごとに。",
  "Allow companion texting during this heartbeat": "このハートビート中のコンパニオンテキストを許可",
  "Lets this heartbeat's own tick text another companion (text_companion) and get their reply back, up to the exchange limit below. Off by default — a diary-style heartbeat, for example, usually doesn't need it.":
    "このハートビートの実行中に、別のコンパニオンにテキストを送って返信を受け取れるようにします（text_companion）。回数は下のやり取りの上限まで。デフォルトはオフ — 例えば日記のようなハートビートには通常不要です。",
  "Exchange limit": "やり取りの上限",
  "The most exchanges this tick may have with another companion. The companion decides whether to use any of it at all, and doesn't have to reach the limit.":
    "この実行が別のコンパニオンと行える最大のやり取り回数です。使うかどうかはコンパニオン自身が判断し、上限まで使う必要はありません。",
  "texting up to %s": "テキスト上限%s回",
  "own session per run": "実行ごとに専用セッション",
  "latest conversation": "最新の会話",
  "chosen session": "選んだセッション",
  "Save heartbeat": "ハートビートを保存",
  "No heartbeats yet.": "ハートビートはまだありません。",
  "every %s %s": "%s %sごと",
  "calls you": "あなたに通話",
  "silent": "サイレント",
  "ongoing session": "継続セッション",
  "Last run failed:": "前回の実行が失敗しました:",
  "Last run:": "前回の実行:",
  "next:": "次回:",
  "inactive": "無効",
  "last:": "前回:",
  "This heartbeat came due while the app was closed (or nobody answered its call). It won't run until you decide.":
    "このハートビートはアプリを閉じている間に期限が来ました（または通話に誰も応答しませんでした）。あなたが判断するまで実行されません。",
  "past due": "期限超過",
  "Run it once now, then reschedule from now": "今すぐ 1 回実行し、今を起点に再スケジュールします",
  "Skip the missed run — wait for the next scheduled slot":
    "逃した実行はスキップし、次回の予定時刻を待ちます",
  "Execute": "実行",
  "Defer": "延期",
  "(current session #%s)": "（現在のセッション #%s）",
  "Scheduled prompts — imported inactive, ready to review and switch on":
    "定期プロンプト — 無効状態でインポートされ、確認してから有効化できます",

  // ── List sorting (Companions / Avatars) ───────────────────────────────
  "List order": "並び順",
  "Sort: name": "並び順: 名前",
  "Sort: created": "並び順: 作成順",

  // ── Avatar editor: Tune model dialog (FaceTuningDialog) ───────────────
  "Tune model": "モデルを調整",
  "How strongly the face moves on this model, which of its shapes it uses, and how far its arms hang out when standing — for a model whose expressions come out too big or too small, that has its own, or whose arms go through its body or clothes":
    "このモデルで顔がどれだけ動くか、どのシェイプを使うか、立っているときに腕をどれだけ開くか — 表情が大きすぎる・小さすぎるモデル、独自のシェイプを持つモデル、腕が体や服を貫通するモデル向けです",
  "How strongly each part of the face moves on this model. 1 plays the shapes as the model's author drew them. Auto-tune scales down the parts this model draws bigger than a typical VRoid model. Play a part, a feeling or a gesture to see it; the sliders it uses light up.":
    "このモデルで顔の各パーツがどれだけ動くかを設定します。1 はモデル作者が作ったとおりのシェイプです。「自動調整」は、一般的な VRoid モデルより大きく動くパーツを小さくします。パーツ・気持ち・ジェスチャーを再生すると確認でき、使われているスライダーが光ります。",
  "No match": "一致なし",
  "Add a shape… (search by name or meaning)": "シェイプを追加…（名前か意味で検索）",
  "Could not load this model.": "このモデルを読み込めませんでした。",
  "Off: this part shows nothing on this model.": "オフ: このモデルではこのパーツは何も表示しません。",
  "Your shapes, in place of what rexclaw finds:": "rexclaw が見つけるものの代わりに使う、あなたのシェイプ:",
  "Not on this model. Add its shapes to use it.": "このモデルにはありません。使うにはシェイプを追加してください。",
  "Found by name": "名前で検出",
  "From the model's own emotion expressions (their eye or mouth half).":
    "モデル自身の感情表情から（目または口の半分）。",
  "From the model's expression": "モデルの表情から",
  "Face close up": "顔のアップ",
  "Head and shoulders": "胸から上",
  "drag to turn, scroll to zoom": "ドラッグで回転、スクロールでズーム",
  "Back to the normal size": "通常サイズに戻す",
  "Pop out: a bigger preview beside the sliders": "ポップアウト: スライダーの横に大きなプレビュー",
  "no face part on this model": "このモデルに該当する顔パーツなし",
  "Nothing played yet.": "まだ何も再生していません。",
  "Play this feeling at level %s": "この気持ちをレベル %s で再生",
  "Levels: 1 light, 2 clear, 3 peak. A slider scales its part at every level.":
    "レベル: 1 軽め、2 はっきり、3 ピーク。スライダーはすべてのレベルでそのパーツを拡大縮小します。",
  "Loading the model…": "モデルを読み込み中…",
  "Body": "体",
  "Arm spread": "腕の開き",
  "Procedural idle events": "自動待機モーション",
  "What the companion does now and then while standing idle, for this model. Not used when the avatar has its own idle animation.":
    "待機中に立っているとき、このモデルでときどき行う動作です。アバターに独自の待機アニメーションがある場合は使われません。",
  "Hand on hip": "腰に手を当てる",
  "Weight shifts": "重心移動",
  "Now and then, when standing idle, the companion moves their weight onto one leg, or out and back, and the hips sway with it. Turn it off to keep the weight on both legs (a hand on the hip still leans onto its side).":
    "待機中に立っているとき、ときどき片足に重心を移したり、少し移して戻したりし、それに合わせて腰が揺れます。オフにすると重心は両足のままです（腰に手を当てるときは、その側に体重を預けます）。",
  "about %s an hour": "1時間に約 %s 回",
  "Now and then, when standing idle, the companion rests a hand on the hip. Turn it off for a model the pose doesn't suit.":
    "待機中に立っているとき、ときどき腰に手を当てます。このポーズが合わないモデルではオフにしてください。",
  "How far the arms hang out from the body when standing idle, in degrees on top of what rexclaw measures for this model. Raise it if the hands or arms go through the hips or a skirt; lower it if they hang too wide. Not used when the avatar has its own idle animation.":
    "待機中に立っているとき、腕を体からどれだけ離して下ろすか（このモデルに対して rexclaw が測った角度に加える度数）。手や腕が腰やスカートを貫通するなら上げ、開きすぎなら下げてください。アバターに独自の待機アニメーションがある場合は使われません。",
  "This model": "このモデル",
  "Typical": "一般的",
  "Not on this model": "このモデルにはありません",
  "Choose this part's shapes on the model": "このパーツに使うモデルのシェイプを選ぶ",
  "Back to the shapes rexclaw finds by itself": "rexclaw が自動で見つけるシェイプに戻す",
  "Automatic": "自動",
  "This part shows nothing on this model": "このモデルではこのパーツを何も表示しない",
  "Feelings": "気持ち",
  "What each feeling shows at each level. Keep or drop its built-in parts, and add parts or the model's own shapes at weights of your own: heart or star eyes, say, which look broken half-way, so give them 1.":
    "各気持ちが各レベルで何を表示するか。組み込みのパーツを残すか外し、パーツやモデル自身のシェイプを好きな強さで追加できます。たとえばハートや星の目は途中の値だと崩れて見えるので 1 にしてください。",
  "own at level": "独自設定のレベル",
  "Play this feeling at this level": "この気持ちをこのレベルで再生",
  "Built-in parts": "組み込みパーツ",
  "as it arrives": "表れるとき",
  "none": "なし",
  "Add a part…": "パーツを追加…",
  "Individual shapes": "個別のシェイプ",
  "The model's own shapes behind the parts above, for a part made of several: the smiling eyes move both the eyes and the brows, for example. These multiply with the part's slider.":
    "上のパーツの元になっているモデル自身のシェイプです（複数のシェイプでできたパーツ用。たとえば笑顔の目は目と眉の両方を動かします）。パーツのスライダーと掛け合わされます。",
  "Scale down the parts this model draws bigger than a typical VRoid model":
    "一般的な VRoid モデルより大きく動くパーツを小さくする",
  "Auto-tune": "自動調整",
  "Everything back to the model as rexclaw finds it: every slider to 1, the parts' own shapes and the feelings' setups cleared":
    "すべてを rexclaw が見つけたモデルの状態に戻します: スライダーはすべて 1、パーツ独自のシェイプと気持ちの設定はクリア",
  "Reset": "リセット",
  // feelings the face director plays (ids)
  "warm": "あたたかい",
  "happy": "うれしい",
  "teasing": "からかい",
  "excited": "わくわく",
  "proud": "得意げ",
  "puzzled": "困惑",
  "surprised": "びっくり",
  "embarrassed": "照れ",
  "huffy": "むっ",
  "worried": "心配",
  "scared": "こわい",
  "sad": "かなしい",
  "annoyed": "いらいら",
  // gestures the preview plays
  "Nod": "うなずき",
  "a yes: a nod with the brows raised": "肯定: 眉を上げてうなずく",
  "head nod": "頭のうなずき",
  "Shake": "首振り",
  "a no: a head shake with the brows knitted": "否定: 眉をひそめて首を横に振る",
  "head shake": "頭の首振り",
  "Wink": "ウィンク",
  "a wink at the end of the line": "セリフの最後にウィンク",
  "Glance": "視線そらし",
  "looking away to think: up and aside for a few seconds, as when asked something or puzzled":
    "考えるために目をそらす: 何かを聞かれたときや困ったときのように、数秒間上の横を見る",
  "Level 1 · light": "レベル 1 · 軽め",
  "Level 2 · clear (stays under a level-3 peak)": "レベル 2 · はっきり（レベル 3 のピークの下でも続く）",
  "Level 3 · peak (a few seconds over level 2, then fades back)": "レベル 3 · ピーク（レベル 2 の上に数秒、その後戻る）",
  // face parts (face_motion.js FACE_TUNING)
  "Brows": "眉",
  "Raised": "上げ",
  "Knitted": "ひそめ",
  "Worried": "困り眉",
  "Eyes": "目",
  "Widened": "見開き",
  "Smiling eyes": "笑顔の目",
  "Soft eyes": "穏やかな目",
  "Sad eyes": "悲しい目",
  "Angry eyes": "怒りの目",
  "Eye movement": "目の動き",
  "Mouth": "口",
  "Smile": "ほほえみ",
  "Smirk": "にやり",
  "Pout": "口をとがらせる",
  "Grin": "にっこり",
  "Sad mouth": "悲しい口",
  "Tense mouth": "こわばった口",
  "Angry mouth": "怒りの口",
  "Shocked mouth": "驚きの口",
  "Blush": "赤面",
  "Their own emotions (set_emotion)": "モデル自身の感情（set_emotion）",

  // ── Avatar editor: collapsible list rows ──────────────────────────────
  "partner:": "パートナー:",
  "Revert this entry to how it was when you opened it (a new entry is removed)":
    "このエントリを開いた時点の状態に戻します（新規エントリは削除されます）",
  "Keep the edits in the draft — 'Save avatar' writes them to the pack":
    "編集は下書きに保持されます — 「アバターを保存」でパックに書き込まれます",

  // ── Companion delete: linked-avatar tickbox ───────────────────────────
  "Also delete its avatar '%s' (pack files included)":
    "アバター「%s」も削除する（パックのファイルを含む）",
  "Avatar kept: %s": "アバターは残されました: %s",

  // ── Row-draft flush on main Save ──────────────────────────────────────
  "The open heartbeat draft is incomplete — finish it or cancel it, then save again.":
    "開いているハートビートの下書きが未完成です — 完成させるかキャンセルしてから、もう一度保存してください。",
  "The open story draft is incomplete — finish it or cancel it, then save again.":
    "開いているストーリーの下書きが未完成です — 完成させるかキャンセルしてから、もう一度保存してください。",
  "The open MCP connection draft is incomplete — finish it or cancel it, then save again.":
    "開いている MCP 接続の下書きが未完成です — 完成させるかキャンセルしてから、もう一度保存してください。",

  // ── Avatar editor: motion & built-in gesture whitelist ────────────────
  "Motion & gestures": "モーションとジェスチャー",
  "Restrict built-in gestures to a whitelist": "組み込みジェスチャーをホワイトリストに限定する",
  "Offer the companion only the built-in gestures picked below (its play_gesture tool and the gesture panel). With nothing picked, built-in gestures are off entirely and only this avatar's custom gestures remain.":
    "下で選んだ組み込みジェスチャーだけをコンパニオンに提供します（play_gesture ツールとジェスチャーパネルの両方）。何も選ばない場合、組み込みジェスチャーは完全にオフになり、このアバターのカスタムジェスチャーだけが残ります。",
  "Nothing picked — built-in gestures are off for this avatar.":
    "何も選ばれていません — このアバターでは組み込みジェスチャーはオフです。",
  "Add a built-in gesture…": "組み込みジェスチャーを追加…",
  "All built-in gestures added": "組み込みジェスチャーはすべて追加済みです",
  "Restrict 2D gestures to a whitelist": "2D ジェスチャーをホワイトリストに限定する",
  "Offer the companion only the 2D gestures picked below: the motions that came with this avatar's rigged 2D looks. With nothing picked, they are off entirely.":
    "下で選んだ 2D ジェスチャー（このアバターのリグ付き 2D ルックに付属するモーション）だけをコンパニオンに提供します。何も選ばない場合は完全にオフになります。",
  "Nothing picked — 2D gestures are off for this avatar.":
    "何も選ばれていません — このアバターでは 2D ジェスチャーはオフです。",
  "Add a 2D gesture…": "2D ジェスチャーを追加…",
  "All 2D gestures added": "2D ジェスチャーはすべて追加済みです",
  "These only play while a rigged 2D look is worn. The descriptions tell the companion when to use them. Add your own from Live2D motion files (.motion3.json), which VTube Studio can record; one named like a gesture the look came with replaces it.":
    "リグ付き 2D ルックを着ているあいだだけ再生されます。説明は、いつ使うかをコンパニオンに伝えます。Live2D のモーションファイル（.motion3.json。VTube Studio で録画できます）から自分のものを追加できます。ルックに付属するジェスチャーと同じ名前にすると、そちらと置き換わります。",
  "Back to the file's own description": "ファイル内の説明に戻す",
  "2D idle animation (optional)": "2D 待機アニメーション（任意）",
  "What the avatar's rigged 2D looks stand on instead of the built-in idle: a Live2D motion file (.motion3.json), such as one VTube Studio records. It loops, and moves the head, the body and the arms the drawing has; the face, blinks and gaze stay the companion's.":
    "アバターのリグ付き 2D ルックが、内蔵の待機モーションの代わりに使う Live2D のモーションファイル（.motion3.json）です。VTube Studio で録画したものなどが使えます。ループ再生され、頭と体、絵にある腕を動かします。表情・まばたき・視線はコンパニオンのままです。",

  // ── Settings: Decision model ──────────────────────────────────────────
  "Decision model": "判断モデル",
  "A decision model answers a pile of small questions about one line at once, in a fraction of a second. Features that have to read something while it is still happening use it, and share the one picked here.":
    "判断モデルは、1 つの文についての細かい質問をまとめて、ごく短時間で一度に答えます。進行中の内容をその場で読み取る必要がある機能がこれを使い、ここで選んだモデルを共有します。",
  "Jev (TypeSafe)": "Jev（TypeSafe）",
  "Another model, over an API": "別のモデル（API 経由）",
  "Local model, in Rexclaw": "ローカルモデル（Rexclaw 内）",
  "TypeSafe's hosted model. Usage is billed by TypeSafe. Reads English best.":
    "TypeSafe がホストするモデルです。利用料金は TypeSafe から請求されます。英語の読み取りが最も得意です。",
  "Any server that answers the System One request format Jev introduced: a hosted open decision model, or one you run yourself with LM Studio, llama-server or Ollama. Each line goes to that server instead of TypeSafe. The features here were tuned on Jev's answers, so another model may show more or less than Jev does.":
    "Jev が導入した System One リクエスト形式に応答するサーバーなら何でも使えます。ホストされたオープンな判断モデルや、LM Studio、llama-server、Ollama で自分で動かすモデルなどです。各文は TypeSafe ではなくそのサーバーへ送られます。ここの機能は Jev の回答に合わせて調整されているため、別のモデルでは Jev より反応が多くなったり少なくなったりする場合があります。",
  "Server address": "サーバーのアドレス",
  "The server's address. /v1/systemone is added unless the address already ends in an endpoint.":
    "サーバーのアドレスです。アドレスがすでにエンドポイントで終わっていない場合は /v1/systemone が追加されます。",
  "API key (optional)": "API キー（任意）",
  "The model name the server expects, when it serves more than one. Leave empty for its default.":
    "サーバーが複数のモデルを提供している場合に指定するモデル名です。空欄ならサーバーの既定のモデルを使います。",
  "Pointing things out on your shared screen (point_at_screen) and a roaming companion playing with what's on the screen need a decision model that finds things on a screenshot: Jev (a Jev 1.14 model such as jev-preview), or a local Valen model. They are left out with a model over an API.":
    "共有画面上で指し示す機能（point_at_screen）と、お散歩中のコンパニオンが画面上のものであそぶ機能には、スクリーンショット上のものを見つけられる判断モデルが必要です。Jev（jev-preview などの Jev 1.14 モデル）か、ローカルの Valen モデルです。API 経由のモデルでは提供されません。",
  // This computer (LocalModelsSettings.jsx, server/local_models.py).
  "This computer": "このコンピューター",
  "On this computer": "このコンピューターで動かす",
  "Built in - models the app downloads and runs itself. After downloading, add a voice setup below.":
    "内蔵 - アプリがダウンロードして自分で動かすモデルです。ダウンロードしたら、下で音声セットアップを追加してください。",
  "Built in - can't be removed": "内蔵 - 削除できません",
  "This brain is a small local model: suggested changes to the system prompt":
    "この頭脳は小さなローカルモデルです：システムプロンプトのおすすめの変更",
  "Small models tend to read their actions out loud on calls (\"I lean forward and smile...\"). These changes to Conversational style in the system prompt stop most of it. The lines are from the built-in companions; one you wrote yourself may word them differently.":
    "小さなモデルは、通話中に自分の動作まで声に出しがちです（「I lean forward and smile...」など）。システムプロンプトの Conversational style を次のように変えると、ほとんど収まります。引用している行は内蔵コンパニオンのものです。自分で書いたコンパニオンでは、書き方が違うことがあります。",
  "Replace the line that starts \"%s\" with:": "「%s」で始まる行を、次の行に置き換えます：",
  "Remove the line \"%s\"": "「%s」の行を削除します",
  "In the Length line, remove \"%s\"": "Length の行から「%s」を削除します",
  "In the line about expressing emotions, remove the sentence that starts \"%s\"":
    "感情表現についての行から、「%s」で始まる文を削除します",
  "Text chat uses the same prompt, so they will describe less there too. To keep the original for Grok, duplicate the companion and change the copy.":
    "テキストチャットも同じプロンプトを使うため、そちらでも動作の描写が減ります。Grok 用に元のまま残したいときは、コンパニオンを複製して、複製のほうを変更してください。",
  "These models have no version for this computer yet. They run on 64-bit Windows and Linux, and on Macs with Apple silicon.":
    "このコンピューター向けのモデルはまだありません。64 ビットの Windows と Linux、Apple シリコンの Mac で動きます。",
  "Download the recommended models (%s GB)": "おすすめのモデルをダウンロード（%s GB）",
  "Free and private. Good for casual chat and roleplay. For reliable tool use, we recommend a cloud model. The recommended brain needs about 2 GB of graphics memory.":
    "無料でプライベート。気軽な会話やロールプレイに向いています。ツールを確実に使わせたいときは、クラウドのモデルをおすすめします。おすすめの頭脳はビデオメモリを約 2 GB 使います。",
  "These downloads are only our current recommendations. To use a model of your choice, see Your own models below, or add a separate connection to an app like LM Studio.":
    "ここにあるのは、現時点でのおすすめです。好きなモデルを使うには、下の「自分のモデル」をご覧いただくか、LM Studio などのアプリへの接続を別に追加してください。",
  "Download the models, add a voice setup that uses them, then pick that setup for a companion in the Companions tab.":
    "モデルをダウンロードし、それを使う音声セットアップを追加したら、「コンパニオン」タブでそのセットアップを選びます。",
  "Your own voices": "自分の声",
  "From a recording:": "録音から：",
  "one person talking for about 10 seconds, with no music. Use your own voice, or one you have permission to use. Pocket TTS and ZONOS3 Mini can both speak with it: the one picked in the voice setup does the copying.":
    "1 人が話している、音楽なしの 10 秒ほどの録音。自分の声か、使用の許可を得た声を使ってください。Pocket TTS と ZONOS3 Mini のどちらでも使え、音声セットアップで選んだほうが声をまねます。",
  "Your own models": "自分のモデル",
  "For a bigger or different model. Put its .gguf file in this folder, press Refresh, then pick it in a voice setup.":
    "より大きなモデルや別のモデルを使う場合。.gguf ファイルをこのフォルダーに置き、「更新」を押してから、音声セットアップで選んでください。",
  "Brain: runs on llama.cpp, so any .gguf chat model it supports works. Pick one that can use tools. To let it see pictures, put its vision file (mmproj) in the same folder.":
    "頭脳：llama.cpp で動くので、対応している .gguf のチャットモデルなら使えます。ツールを使えるモデルを選んでください。画像を見せるには、そのモデルの視覚ファイル（mmproj）を同じフォルダーに入れてください。",
  "Voice or speech to text: a .gguf made for audio.cpp. Other .gguf versions won't work. These run on the graphics card.":
    "音声または音声認識：audio.cpp 用の .gguf。ほかの .gguf は使えません。グラフィックカードで動きます。",
  "Find one": "探す",
  "Fish Audio's voices take speech tags such as laughs and whispers:": "Fish Audio の音声は、笑いやささやきなどの音声タグに対応しています：",
  "5 GB. Needs more than 8 GB of graphics memory for calls. Personal use only.":
    "5 GB。通話には 8 GB を超えるグラフィックメモリが必要です。個人利用のみ。",
  "10.5 GB. Needs about 12 GB of graphics memory. English and Japanese.":
    "10.5 GB。約 12 GB のグラフィックメモリが必要です。英語と日本語。",
  "17 GB or more, and more graphics memory than that. The newest.":
    "17 GB 以上。グラフィックメモリはそれより多く必要です。最新のモデルです。",
  "Speech to text, if the built-in ones don't suit you:": "内蔵の音声認識が合わない場合：",
  "2.4 GB (q8_0). The full-size version of the built-in Nano. More accurate, but slower.":
    "2.4 GB（q8_0）。内蔵の Nano のフルサイズ版です。より正確ですが、遅くなります。",
  "0.9 GB. For 15 languages the Nano doesn't have, such as Russian, Hindi and Turkish.":
    "0.9 GB。ロシア語、ヒンディー語、トルコ語など、Nano にない 15 言語に使えます。",
  "%s (missing)": "%s（見つかりません）",
  "Not a voice or speech-to-text model Rexclaw can use.": "Rexclaw で使える音声・音声認識モデルではありません。",
  "Remove the voice %s?": "声「%s」を削除しますか？",
  "%s in other languages": "%s のほかの言語",
  "For Phonon:": "Phonon 用：",
  "make a voice on Gradium's website, then import it here.": "Gradium のサイトで声を作り、ここに読み込みます。",
  "Import a Phonon voice": "Phonon の声を読み込む",
  "1. Sign in at studio.gradium.ai and make a voice, from a description or a recording.\n2. Choose Download for Phonon. You get a .safetensors file.\n3. Pick that file here.\n\nGradium's terms say what you may use the voice for.":
    "1. studio.gradium.ai にサインインし、説明文か録音から声を作ります。\n2.「Download for Phonon」を選ぶと、.safetensors ファイルが手に入ります。\n3. そのファイルをここで選びます。\n\n声を何に使えるかは、Gradium の利用規約で確認してください。",
  "For any companion": "すべてのコンパニオン",
  "Any gender": "性別：すべて",
  "Any accent": "アクセント：すべて",
  "Any style": "スタイル：すべて",
  "Female": "女性",
  "Male": "男性",
  "Anime-style": "アニメ風",
  "Yours": "自分の声",
  "American": "アメリカ",
  "British": "イギリス",
  "Canadian": "カナダ",
  "Scottish": "スコットランド",
  "Brazilian": "ブラジル",
  "Spanish": "スペイン",
  "Mexican": "メキシコ",
  "Dutch": "オランダ",
  "Norwegian": "ノルウェー",
  "Swedish": "スウェーデン",
  "Finnish": "フィンランド",
  "Polish": "ポーランド",
  "Arabic": "アラビア",
  "Indian": "インド",
  "Northern Irish": "北アイルランド",
  "Search, e.g. warm": "検索（例：warm）",
  "No voice matches.": "当てはまる声がありません。",
  "Samples": "聞きくらべ",
  "They say": "セリフ",
  "Play all": "すべて再生",
  "Play %s": "%s を再生",
  "In use": "使用中",
  "Use this voice": "この声を使う",
  "For %s": "%s 向け",
  "Voices for %s": "%s の声",
  "English, Japanese and 12 other languages.": "英語、日本語、ほか 12 言語。",
  "For older computers. English, Spanish, Italian or Portuguese, set in the voice setup.":
    "古いコンピューター向け。英語、スペイン語、イタリア語、ポルトガル語から音声セットアップで選びます。",
  "By NVIDIA. The lightest, made for voice characters.": "NVIDIA 製。いちばん軽く、音声キャラクター向けです。",
  "By NVIDIA. Larger and better with tools. Needs about 4 GB of graphics memory.": "NVIDIA 製。大きめで、ツールをより上手に使います。ビデオメモリを約 4 GB 使います。",
  "By Google. The model Bolt E2B is based on.": "Google 製。Bolt E2B の元になったモデルです。",
  "Optional. Lets companions see your screen and pictures. On an 8 GB graphics card, set Context length to 32,000 in the voice setup.":
    "任意。コンパニオンが画面や画像を見られるようになります。8 GB のグラフィックカードでは、音声セットアップの「コンテキスト長」を 32,000 にしてください。",
  "Optional. Lets companions see your screen and pictures. Uses 1 GB more graphics memory.":
    "任意。コンパニオンが画面や画像を見られるようになります。ビデオメモリをさらに 1 GB 使います。",
  "By Gradium. The quickest, with 84 voices in 17 accents. English only.": "Gradium 製。いちばん速く、17 のアクセント、84 種類の声つき。英語のみです。",
  "By Kyutai. Quick, natural voices. Can copy a recording.": "Kyutai 製。速くて自然な声。録音した声もまねられます。",
  "By Zyphra. Copies a recording best. 43 languages, but slower to start.":
    "Zyphra 製。録音した声にいちばんよく似ます。43 言語対応ですが、話し始めは遅めです。",
  "Used for companions without a voice of their own for this setup. Automatic gives Eve, Ara, Rex, Leo and Sal a voice each.":
    "このセットアップ用の声を設定していないコンパニオンに使います。「自動」にすると Eve、Ara、Rex、Leo、Sal にそれぞれ別の声が割り当てられます。",
  "Add a voice setup that runs on this computer": "このコンピューターで動く音声セットアップを追加",
  "%s of %s GB": "%s / %s GB",
  "Download stopped. Starting it again goes on from where it was.": "ダウンロードを止めました。もう一度始めると続きから再開します。",
  "Recommended": "おすすめ",
  "made for %s tokens": "%s トークンまで対応",
  "sees pictures": "画像を見られます",
  "Too short for most companions: their instructions alone take about 18,000 tokens.": "ほとんどのコンパニオンには短すぎます。指示だけで約 18,000 トークンを使います。",
  "Download the program that runs them": "モデルを動かすプログラムをダウンロード",
  "Choose a recording": "録音を選ぶ",
  "Add voice": "声を追加",
  "Refresh": "更新",
  "Context length (tokens)": "コンテキスト長（トークン）",
  "How much the model holds at once: the companion's prompt, the conversation and the reply. Lower it when a big model is slow, since a longer one takes more of the graphics card's memory. A model made for less gets what it was made for.":
    "モデルが一度に扱える量です。コンパニオンのプロンプト、会話、返答がすべて入ります。長いほどビデオメモリを多く使うため、大きなモデルが遅いときは下げてください。もっと短い長さ用のモデルには、そのモデルの上限が使われます。",
  "A model the app runs on your processor. Nothing you say leaves this computer.": "アプリがプロセッサーで動かすモデルです。話した内容がこのコンピューターの外に出ることはありません。",
  "A voice the app runs on your processor. Nothing is billed.": "アプリがプロセッサーで動かす声です。料金はかかりません。",
  "A small model the app runs on your graphics card. Free and private, and much simpler than Grok: expect shorter memory for detail and more slips with tools.":
    "アプリがグラフィックカードで動かす小型モデルです。無料でプライベートですが、Grok よりずっと単純です。細かいことを忘れやすく、ツールの失敗も多くなります。",
  "Voice on this computer": "このコンピューターの声",
  "Runs on": "実行先",
  "Short spoken replies": "短い話し言葉の返答",
  "The model's own switch for conversation: shorter answers without formatting. Turn it off for roleplay, for longer scenes with more description. Nemotron Bolt has it; other models ignore it.":
    "モデル自体に備わった会話向けの切り替えです。書式なしの短い返答になります。ロールプレイではオフにすると、描写の多い長めの場面になります。対応しているのは Nemotron Bolt で、ほかのモデルでは無視されます。",
  "The setup's default voice": "セットアップの既定の声",
  // Local models (DecisionLocalSettings.jsx).
  "Valen-Decision is an open decision model that runs on your own computer, so nothing it reads leaves it and nothing is billed. Like Jev it finds things on a screenshot. Each size is a separate download, kept in the app's data folder; pick the one your computer can hold (the larger ones judge better).":
    "Valen-Decision は、お使いのコンピューター上で動くオープンな判断モデルです。読み取った内容が外部に送られることはなく、料金もかかりません。Jev と同じく、スクリーンショット上のものを見つけられます。サイズごとに別途ダウンロードが必要で、アプリのデータフォルダーに保存されます。お使いのコンピューターに収まるものを選んでください（大きいほうが判断の精度は高くなります）。",
  "Your graphics card has %s GB of video memory.": "お使いのグラフィックカードのビデオメモリは %s GB です。",
  "No NVIDIA graphics card found.": "NVIDIA のグラフィックカードが見つかりません。",
  "needs a %s GB graphics card": "%s GB のグラフィックカードが必要",
  "fits yours": "お使いのカードに収まる",
  "too big for yours": "お使いのカードには大きすぎる",
  "Delete this model from the data folder.": "このモデルをデータフォルダーから削除します。",
  "Remove %s? Its files are deleted from the data folder.": "%s を削除しますか？ファイルはデータフォルダーから削除されます。",
  "The app and Windows use video memory too, so a model needs a card that holds both. One that doesn't fit answers in minutes instead of tenths of a second, on the graphics card or on the processor, and the features that ask it get nothing.":
    "アプリと Windows もビデオメモリを使うため、モデルには両方が収まるカードが必要です。収まらないモデルは、グラフィックカードでもプロセッサーでも、0.1 秒単位ではなく分単位でしか答えられず、それを使う機能は何も受け取れません。",
  "About %s GB to download.": "ダウンロードサイズは約 %s GB です。",
  "the graphics card": "グラフィックカード",
  "the processor": "プロセッサー",
  "Downloaded; loads when Settings are saved with it picked":
    "ダウンロード済み。選択して設定を保存すると読み込まれます",
  "Where the model runs. Automatic uses the graphics card when it holds the model beside the app.":
    "モデルを動かす場所です。「自動」では、アプリと一緒にモデルが収まる場合にグラフィックカードを使います。",
  "Graphics card": "グラフィックカード",
  "Processor": "プロセッサー",
  "TypeSafe API key": "TypeSafe API キー",
  "Jev model": "Jev モデル",
  "Live memory recall (experimental)": "会話中の記憶想起（実験的）",
  "An inserted note can slightly delay the reply. You can read the exact note in History → Sessions.":
    "メモが追加されると、返答が少し遅れる場合があります。追加されたメモの全文は「履歴 → セッション」で確認できます。",
  "Live memory cooldown (seconds)": "記憶想起のクールダウン（秒）",
  "Pause memory lookups after a note is admitted. Default: 60 seconds. Set to 0 for no pause; either way the same memory waits two weeks before it can come up again. Start a new call after changing this setting.":
    "記憶のメモが応答に渡された後、検索を一時停止します。初期値は60秒です。0にすると待機時間がなくなりますが、いずれの場合も同じ記憶が再び使われるまでには2週間の間隔が空きます。変更後は新しい通話を開始してください。",
  "Live memory cooldown must be a whole number from 0 to 3600 seconds.": "記憶想起のクールダウンは0〜3600秒の整数で指定してください。",
  "Invalid live memory mode.": "記憶想起の設定値が不正です。",
  "Recall a shared joke, distinctive event or familiar habit while you speak. Uses the decision model above and requires memory tools on the companion. Available in voice calls with one companion; start a new call after changing this setting.":
    "あなたが話している間に、共通の冗談、印象的な出来事、馴染みの習慣を思い出します。上記の判断モデルを使用し、コンパニオンの記憶ツールを有効にする必要があります。1 対 1 の音声通話で利用できます。設定を変更した後は、新しく通話を開始してください。",
  "jev-latest is TypeSafe's alias for their newest Jev release. Enter a version such as jev-1.13.0 to stay on it when a new one comes out. Test shows the version the name resolves to.":
    "jev-latest は TypeSafe の最新 Jev リリースを指すエイリアスです。jev-1.13.0 のようにバージョンを入力すると、新しいリリースが出てもそのバージョンを使い続けます。テストで、その名前が実際にどのバージョンを指すかを確認できます。",
  "Test": "テスト",
  "Test TTS": "声をテスト",
  "Test voice": "声をテスト",
  "Only the voice: it speaks a line with the settings as they are here, saved or not.":
    "声だけを試します。保存前でも、ここにある設定のまま一言話します。",
  "Save the voice's connection first.": "先に声の接続を保存してください。",
  "Hear this voice say a line, with the voice and speed picked here. No need to save first.":
    "ここで選んだ声と速さで一言話すのを聞けます。先に保存する必要はありません。",
  "Hi! This is how I sound. So, what are we doing today?": "こんにちは！こんな声で話します。さて、今日は何をしましょうか？",
  "Hi, I'm %s. This is how I sound when we talk. So, what are we doing today?":
    "こんにちは、%sです。お話しするときはこんな声です。さて、今日は何をしましょうか？",
  "first call": "初回",
  "then": "以降",
  "Used by: Expressive face and head, Automated background gestures, Live memory recall and picking who speaks next in a group call. Background gestures and group-call turn selection fall back to the turn director model without a decision model, and without an xAI key either to the quick model of your companion's voice setup brain.":
    "使用する機能：豊かな表情と頭の動き、自動背景ジェスチャー、会話中の記憶想起、グループ通話での次の話者の選択。判断モデルがない場合、自動背景ジェスチャーと話者の選択にはターンディレクターモデルを使用し、xAI キーもない場合はコンパニオンの音声セットアップのブレインのクイックモデルを使用します。",

  // ── Settings / mascot: background avatar motion ───────────────────────
  "Background Avatar Motion": "アバターの自動モーション",
  "Extra body language on top of the avatar's own gesture set, picked up in the background.":
    "アバター本来のジェスチャーに加えて、自動で拾われる body language です。",
  "Automated background gestures while speaking (legacy)":
    "発話中の自動ジェスチャー（レガシー）",
  "Neural body motion is now the recommended way to get body language while they speak; the two can run together.":
    "発話中のボディランゲージには、現在はニューラルボディモーションをおすすめします。両方を同時に使うこともできます。",
  "Your companion gestures along with what they're saying: a bow for thanks, a shrug for \"oh well\". Needs a motion clip library to pick from.":
    "コンパニオンが話している内容に合わせてジェスチャーします。お礼にはお辞儀、「まあいいか」には肩をすくめる、といった具合です。選択元となるモーションライブラリが必要です。",
  "Gestures along with what they're saying. Matched per sentence by the director model, so it adds a little usage.":
    "話している内容に合わせてジェスチャーします。文ごとにディレクターモデルが選ぶため、利用量が少し増えます。",
  // Who picks the clip: the decision model when one is set up, else the
  // director model. No setting of its own.
  "The decision model reads each sentence against the clip library, so the gesture is ready before the line is spoken (Jev answers in about a quarter of a second). Sent for each line: the sentence itself and your companion's \"## Identity\" and \"## Personality\" sections.":
    "判断モデルが各文をクリップライブラリと照らし合わせるため、その文が読み上げられる前にジェスチャーが用意されます（Jev は約 0.25 秒で答えます）。文ごとに送られるのは、その文自体と、コンパニオンの「## Identity」「## Personality」セクションだけです。",
  "The turn director model set below reads each sentence against the clip library (without an xAI key: the quick model of your companion's voice setup brain). Set up a decision model below and it does it instead; Jev is faster, cheaper and a better match.":
    "下で設定するターンディレクターモデルが、各文をクリップライブラリと照らし合わせます（xAI キーがない場合は、コンパニオンの音声セットアップのブレインのクイックモデル）。下で判断モデルを設定すると、代わりにそのモデルが担当します。Jev ならより速く、より安く、より適切に選びます。",
  "Expressive face and head while speaking (requires a decision model)":
    "発話中の表情と頭の動き（判断モデルが必要）",
  "Your companion's face and head follow what each sentence means, and what you say to them as you say it: a smile, a frown, a nod on a yes, a shake on a no, a look away while they think. Built from the avatar's own expressions, so any VRM works. Their own big emotions still play on top. Needs a decision model, set below. Applies from the next call.":
    "コンパニオンの表情と頭の動きが、各文の意味と、話している最中のあなたの言葉に反応します。微笑む、眉をひそめる、「はい」でうなずく、「いいえ」で首を振る、考えている間は視線を外す、といった具合です。アバター自身の表情から組み立てるため、どの VRM でも動作します。コンパニオン自身の大きな感情表現はその上に重ねて再生されます。下で設定する判断モデルが必要です。次回の通話から適用されます。",
  "Sent to the decision model for each line: the sentence itself (yours as text, about once a second while you speak), the last two messages of the conversation, and your companion's \"## Identity\" and \"## Personality\" sections, each up to the next heading. Nothing else goes: not their memories, their lore, the rest of their prompt, or your voice. Those two sections are what set how much a feeling shows and how an ambiguous line reads in character, so keep your companion's prompt in the standard section format. A prompt without those headings falls back to its first 1200 characters, whatever they happen to be.":
    "文ごとに判断モデルへ送られるのは、その文自体（あなたの発言は、話している間およそ 1 秒ごとにテキストで）、直前 2 件のメッセージ、そしてコンパニオンの「## Identity」「## Personality」セクション（それぞれ次の見出しまで）です。それ以外は送られません。メモリ、ロア、プロンプトの残りの部分、あなたの音声はいずれも送られません。この 2 つのセクションが、感情のあらわれ方と、曖昧な文がそのキャラクターらしくどう読まれるかを決めます。そのため、コンパニオンのプロンプトは標準のセクション形式で書いてください。見出しがないプロンプトの場合は、先頭 1200 文字がそのまま使われます。",
  "Small movements while they stand quietly: a weight shift, folded arms, a touch of their hair.":
    "静かに立っている間の小さな動き：重心を移す、腕を組む、髪に触れる。",
  "Idle fidgets": "待機中の小さな動き",
  "Small movements while your companion stands there quietly: a shift of weight, folded arms, a touch of their hair.":
    "コンパニオンが静かに立っている間の小さな動きです。重心を移す、腕を組む、髪に触れる、といったものです。",
  "Fidget every (seconds, average)": "動きの間隔（秒・平均）",
  "An average, not a metronome. The real gap varies either side of it so the movements never fall into a rhythm.":
    "あくまで平均で、メトロノームではありません。実際の間隔はこの前後で変化するため、動きが一定のリズムになることはありません。",
  "No motion library installed, so these have nothing to play yet.":
    "モーションライブラリが未導入のため、再生できるものがまだありません。",

  // ── Credits dialog ────────────────────────────────────────────────────
  "Credits": "クレジット",
  "Rexclaw stands on a lot of other people's work. Licences are as stated by each project; the full text ships with the dependencies themselves.":
    "Rexclaw は多くの方々の成果の上に成り立っています。ライセンスは各プロジェクトの表記に従い、全文は依存関係そのものに同梱されています。",
  "Avatars & animation": "アバターとアニメーション",
  "Motion library": "モーションライブラリ",
  "Minecraft sidecar": "Minecraft サイドカー",
  "pixiv Inc. The built-in gesture clips. Commercial use permitted with credit.":
    "pixiv Inc.。組み込みのジェスチャークリップ。クレジット表記により商用利用可。",
  "MIT, CucumberWorks. The stretch and goodbye gestures, from its sample motions.":
    "MIT、CucumberWorks。stretch と goodbye のジェスチャー（サンプルモーションより）。",
  "MIT. Plays the avatars and their animations.":
    "MIT。アバターとそのアニメーションを再生します。",
  "MIT. The 3D renderer behind every avatar view.":
    "MIT。すべてのアバター表示を支える 3D レンダラー。",
  "MIT, Mochiya. Renders the lilToon materials of converted VRChat avatars; a port of lilToon (MIT, lilxyzw).":
    "MIT、Mochiya。変換した VRChat アバターの lilToon マテリアルを描画します。lilToon（MIT、lilxyzw）の移植です。",
  "MIT, S-Lab, Nanyang Technological University. Source of the speaking gestures and idle fidgets, converted to VRMA by the tool in tools/motion.":
    "MIT、S-Lab, Nanyang Technological University。発話ジェスチャーと待機中の小さな動きの出典。tools/motion のツールで VRMA に変換しています。",
  "Apache-2.0. The offline speech models that listen for wake phrases.":
    "Apache-2.0。ウェイクフレーズを聞き取るオフライン音声モデル。",
  "CC0. The recorded beds heartbeat-drone, void-drone (bassimat), relaxation-pads, angelic-pad (PhonZz) and emanation (Kronek9), and the music space-pad and cosmic-glow (Andrewkn). Sources in assets/audio/beds/CREDITS.md.":
    "CC0。録音ベッドの heartbeat-drone、void-drone（bassimat）、relaxation-pads、angelic-pad（PhonZz）、emanation（Kronek9）と、音楽の space-pad、cosmic-glow（Andrewkn）。出典は assets/audio/beds/CREDITS.md に記載。",
  "Wilhelm scream (Wikimedia Commons)": "ウィルヘルムの叫び（Wikimedia Commons）",
  "CC0 as tagged on Wikimedia Commons. The stock movie scream first recorded in 1951.":
    "Wikimedia Commons の表示では CC0。1951 年に初めて録音された、映画でおなじみの叫び声。",
  "Freesound: 29 contributors": "Freesound：29 人の投稿者",
  "CC0. The built-in sound effects companions play in calls, by 5ro4, adriann, audiosmedia, bone666138, Breviceps, CapsLok, cdiupe, facklere, FlashTrauma, fortnight, GreatNate98, guitarguy1985, Higgs01, jayfrosting, KenRT, kirbydx, laft2k, magnuswaker, mbthetd, musicvision31, Nox_Sound, Patrick_Corra, plasterbrain, Pól, roboroo, trijohnstone, v0idation, valeriebbb96 and Vein_Adams. Sources in assets/audio/effects/CREDITS.md.":
    "CC0。コンパニオンが通話中に鳴らす内蔵の効果音。作者は 5ro4、adriann、audiosmedia、bone666138、Breviceps、CapsLok、cdiupe、facklere、FlashTrauma、fortnight、GreatNate98、guitarguy1985、Higgs01、jayfrosting、KenRT、kirbydx、laft2k、magnuswaker、mbthetd、musicvision31、Nox_Sound、Patrick_Corra、plasterbrain、Pól、roboroo、trijohnstone、v0idation、valeriebbb96、Vein_Adams。出典は assets/audio/effects/CREDITS.md に記載。",
  "Rexmaw Raids music": "Rexmaw Raids の音楽",
  "CC0. The day sailing music, looped.":
    "CC0。昼の航海の音楽（ループ）。",
  "CC0. The night sailing music, looped.":
    "CC0。夜の航海の音楽（ループ）。",
  "CC BY 3.0, Matthew Pablo (matthewpablo.com). The battle music (the composer's loop).":
    "CC BY 3.0、Matthew Pablo（matthewpablo.com）。戦闘の音楽（作曲者によるループ版）。",
  "CC BY 3.0, Matthew Pablo (matthewpablo.com). The boss music (the Blackmoor Colossus loop).":
    "CC BY 3.0、Matthew Pablo（matthewpablo.com）。ボス戦の音楽（Blackmoor Colossus のループ版）。",
  "CC0. The victory sting (its opening fanfare).":
    "CC0。勝利のジングル（冒頭のファンファーレ）。",
  "CC BY 4.0. The defeat sting.":
    "CC BY 4.0。敗北のジングル。",
  "Camera awareness": "カメラ認識",
  "Apache-2.0, Google. The on-device face and hand models that notice presence and gestures on the shared camera — nothing leaves the device.":
    "Apache-2.0、Google。共有カメラ上で在席とジェスチャーに気づく端末内の顔・手モデル — 端末の外には何も出ません。",
  "Memory search": "記憶検索",
  "Apache-2.0, Google DeepMind. The on-device model behind meaning-based memory search.":
    "Apache-2.0、Google DeepMind。意味による記憶検索を支える端末内モデル。",
  "MIT, Neko Ayaka and contributors. The bot's brain architecture is ported from their Minecraft integration.":
    "MIT、Neko Ayaka および貢献者の皆さん。ボットのブレイン構成は、その Minecraft 連携から移植しています。",
  "MIT, Kolby Nottingham. The fixes to the bot's libraries, several of its skills, and the building designs it can construct.":
    "MIT、Kolby Nottingham。ボットが使うライブラリの修正、いくつかのスキル、そしてボットが建築できる設計図の提供元です。",
  "MIT. mineflayer and friends, the bot's connection to the game.":
    "MIT。mineflayer とその関連ライブラリ。ボットとゲームをつなぎます。",

  // ── Locale-aware call injections (model-facing, not shown in the UI) ────
  "[System]: The call reconnected after a window change on the user's side. Do not greet or announce yourself — simply continue the conversation from where it left off.":
    "[System]: ユーザー側のウィンドウ切り替え後に通話が再接続されました。挨拶や名乗りはせず、会話を中断したところからそのまま続けてください。",
  "You are joining a live voice call already in progress. You have not heard what was said before you joined.":
    "あなたは進行中の音声通話に途中から参加します。参加前に話された内容は聞いていません。",
  "[System]: You have just joined the call. Briefly greet the participants in character.":
    "[System]: いま通話に参加しました。キャラクターを保ったまま、参加者に短く挨拶してください。",
  // Idle events (companion editor) + Live chat (Settings)
  "Idle events": "アイドルイベント",
  "When a voice call goes quiet, the companion gets one of these prompts, drawn at random by weight: a check-in after a silence, a topic to riff on, or a message from your stream's chat to answer (chat channels are set up in Settings → Live chat). Takes effect from the next call.":
    "音声通話が静かになると、コンパニオンにこれらのプロンプトのどれかが重みに応じてランダムに届きます。沈黙のあとの声かけ、話を広げる話題、配信チャットのメッセージへの返答など（チャットのチャンネルは 設定 → ライブチャット で設定します）。次の通話から反映されます。",
  "Enable idle events on voice calls": "音声通話でアイドルイベントを有効にする",
  "How long the call has to stay quiet before an event fires, counted from the end of the companion's last line and started over whenever you speak or type. With two different numbers each quiet stretch picks a random length between them, so events don't land like clockwork.":
    "イベントが発生するまでに通話が静かでなければならない時間です。コンパニオンの最後のセリフが終わった時点から数え、あなたが話したり入力したりするたびに数え直します。2つの値を変えると、静かな時間ごとにその間のランダムな長さが選ばれるので、イベントが機械的な間隔になりません。",
  "Quiet time before an event (seconds)": "イベントまでの静かな時間（秒）",
  "to": "〜",
  "After this many events in a row with no reply from you - and no new stream chat - the events pause until someone speaks, types or chats. Keeps a forgotten call from talking to an empty room, and lets the idle hang-up in Settings end it. 0 never pauses: for streams where the companion should keep going.":
    "あなたからの返事も新しい配信チャットもないままイベントがこの回数続くと、誰かが話す・入力する・チャットするまでイベントを一時停止します。放置された通話で誰もいない部屋に話し続けるのを防ぎ、設定のアイドル時自動切断で通話が終わるようにします。0 にすると一時停止しません（コンパニオンに話し続けてほしい配信向け）。",
  "Pause after this many unanswered events": "返事のないイベントがこの回数続いたら一時停止",
  "Events": "イベント",
  "No events yet.": "イベントはまだありません。",
  "(no prompt)": "（プロンプトなし）",
  "latest %s": "最新 %s 件",
  "after %s s": "%s 秒後",
  "Quiet-moment and stream-chat prompts for calls — imported switched off, ready to review and turn on":
    "通話中の静かな時間や配信チャット向けのプロンプト — オフの状態でインポートされるので、確認してからオンにできます",
  "Save event": "イベントを保存",
  "Silent stream chat injection (standalone)": "配信チャットをそっと挿入（単独）",
  "Inject after (seconds of quiet)": "挿入までの静かな時間（秒）",
  "How long after the last line ends before the unread chat slips in. 0 = as soon as the line has finished playing. The companion sees it before its next reply, whether that reply is to you or to an idle event; chat that arrives later in the same quiet stretch goes in just ahead of the next idle event.":
    "最後のセリフが終わってから未読チャットを差し込むまでの時間です。0 ならセリフの再生が終わった直後。コンパニオンは次の返答の前にそれを目にします — あなたへの返答でも、アイドルイベントへの返答でも。同じ静かな時間のうちにあとから届いたチャットは、次のアイドルイベントの直前に差し込まれます。",
  "Whose chat slips in: your stream's live chat (Twitch and YouTube, Settings → Live chat), or one of your simulated chats.":
    "どのチャットを差し込むか：配信のライブチャット（Twitch と YouTube、設定 → ライブチャット）か、模擬チャットのどれか。",
  "Live chat (Twitch / YouTube)": "ライブチャット（Twitch／YouTube）",
  "Simulated: %s": "模擬：%s",
  "Optional - e.g. 'Bring it up if something stands out.'": "任意 — 例：「気になるものがあれば話題にして。」",
  "The open idle event has no prompt — finish it or cancel it, then save again.":
    "開いているアイドルイベントにプロンプトがありません。入力するかキャンセルしてから、もう一度保存してください。",
  "e.g. Fish facts": "例：魚の豆知識",
  "How often this event is picked compared with the others; the percentage is its share while every event can run. Chat events only take part while there is unread chat. 'When the call starts' events are drawn among themselves. 0 never picks it.":
    "他のイベントと比べてどれくらい選ばれやすいかです。パーセントは、すべてのイベントが実行できるときの割合です。チャットのイベントは未読のチャットがあるときだけ対象になります。「通話の開始時」のイベントは、その中だけで抽選されます。0 にすると選ばれません。",
  "Weight": "重み",
  "What the event does. Prompt only: its prompt, drawn by weight once the call goes quiet. Read stream chat: the same, plus the newest unread messages from your stream's chat - Twitch and YouTube together, each with the viewer's name - so the companion can pick what to answer; it waits while there's no unread chat. Read simulated stream chat: the same from a simulated chat, whose viewers are companions writing as a stream's audience - for trying a stream out in private. Silent stream chat injection (standalone): not drawn - after its own quiet time the newest unread chat slips in as background the companion sees before its next reply, without asking for one. Channels and simulated chats are set up in Settings → Live chat. When the call starts: not on the quiet clock - its prompt is the companion's opening as soon as a call connects or resumes, in place of the usual 'speaks first' greeting and whether or not that is on; with several, one is drawn by weight. The quiet-time events begin after it.":
    "イベントの動作です。プロンプトのみ：通話が静かになると、重みに応じて選ばれたプロンプトが届きます。配信チャットを読む：同じく、配信チャットの最新の未読メッセージ（Twitch と YouTube をまとめて、それぞれ視聴者の名前付き）を添え、どれに返答するかはコンパニオンが選べます。未読のチャットがない間は待機します。模擬配信チャットを読む：同じことを模擬チャットで行います。視聴者役のコンパニオンたちが配信の観客として書き込むチャットで、配信を非公開で試すためのものです。配信チャットをそっと挿入（単独）：抽選には加わらず、専用の静かな時間のあとに最新の未読チャットを背景情報として差し込みます。コンパニオンは次の返答の前にそれを目にしますが、返答を促しはしません。チャンネルと模擬チャットは 設定 → ライブチャット で設定します。通話の開始時：静かな時間の抽選には加わりません。通話がつながった（または再開した）直後に、そのプロンプトがコンパニオンの最初の一言になります。通常の「先に話す」挨拶の代わりで、その設定がオフでも働きます。複数ある場合は重みに応じて 1 つ選ばれ、静かな時間のイベントはそのあとに始まります。",
  "When the call starts": "通話の開始時",
  "e.g. 'Open the stream: greet chat, say what tonight is about, then ask chat a question to get them going.'":
    "例：「配信を始めて：チャットに挨拶し、今夜の内容を伝えてから、チャットに質問を投げかけて盛り上げて。」",
  "Type": "種類",
  "Prompt only": "プロンプトのみ",
  "Read stream chat": "配信チャットを読む",
  // Conversation coach (companion editor)
  "Conversation coach": "会話コーチ",
  "A second model reads this companion's voice calls from the side. When one of the rules below fires - it has been a while since a joke, a gesture, a running gag - it looks for an opening and hands the companion a short thought of their own before one of their next replies. Replies never wait for it. Works in group calls too, each companion with its own coach. Takes effect from the next call.":
    "別のモデルがこのコンパニオンの音声通話を横から読みます。下のルールのどれかが発動すると（冗談やジェスチャー、お決まりのネタからしばらく経ったときなど）、きっかけを探し、次の返答のどれかの前に、コンパニオン自身の短い気づきとして渡します。返答がそれを待つことはありません。グループ通話でも、コンパニオンごとのコーチで動きます。次の通話から有効になります。",
  "Enable the conversation coach on voice calls": "音声通話で会話コーチを有効にする",
  "Coach brain": "コーチの頭脳",
  "The model the coach thinks on: the text chat brain of one of your voice setups (Settings → Models & providers), so a call on a fast voice model can be coached by a slower one that reasons. The conversation is sent to that model's provider.":
    "コーチが考えるのに使うモデルです。音声セットアップ（設定 → モデルとプロバイダー）のどれかのテキストチャットの頭脳を選べるので、速い音声モデルの通話を、じっくり推論する遅いモデルにコーチさせられます。会話はそのモデルのプロバイダーに送られます。",
  "This companion's text chat brain": "このコンパニオンのテキストチャットの頭脳",
  "(setup no longer exists - the coach is off until you pick a brain)":
    "（セットアップはもうありません — 頭脳を選ぶまでコーチはオフです）",
  "The coach can": "コーチにできること",
  "What the coach may use to look things up before it writes a thought - a fact, a name, something recent. The search runs at the brain's provider, so it needs a brain whose provider offers it (Grok, OpenAI, Claude, Gemini); a local model has none. Each search adds a few seconds and its cost. Settings' search limit for a text reply applies.":
    "コーチが気づきを書く前に、事実や名前、最近の出来事を調べるのに使えるものです。検索は頭脳のプロバイダー側で実行されるため、それを提供するプロバイダーの頭脳（Grok、OpenAI、Claude、Gemini）が必要です。ローカルモデルにはありません。検索のたびに数秒とその費用がかかります。設定のテキスト返答の検索上限が適用されます。",
  "Search the web": "ウェブを検索",
  "Search X (a Grok brain only)": "X を検索（Grok の頭脳のみ）",
  "Replies between thoughts": "気づきの間隔（返答数）",
  "After the coach sends a thought, no rule is looked at until the companion has given this many replies - so rules that came due together during a long scene are handed over one at a time, spaced out, rather than back to back. One rule fires per reply at most, the most overdue first. 0 = no spacing.":
    "コーチが気づきを送ったあと、コンパニオンがこの数だけ返答するまで、どのルールも確認されません。長い場面のあいだに同時に期限が来たルールが、立て続けではなく、間をあけて1つずつ渡されます。1回の返答で発動するルールは最大1つで、最も期限を過ぎたものが先です。0 = 間隔なし。",
  "Tracked moments": "記録する出来事",
  "Add moment": "出来事を追加",
  "A yes/no question the decision model answers about every reply, only to keep count: 'Did the companion make a joke in `last_reply`?' gives a rule a 'replies since the last joke' to wait on. It can be about a tool too: 'Did the companion call play_sound_effect with the sound applause in `tool_calls`?' reads the tools they called in that reply, each with its name and arguments. Counts are in this companion's own replies, start at zero and carry over from one call to the next. Requires a decision model (Settings → Decision model). A moment an active rule waits on is counted even when it is switched off here.":
    "判断モデルが返答のたびに答える、はい／いいえの質問です。数を数えるためだけに使います。「Did the companion make a joke in `last_reply`?」なら、ルールが待てる「最後の冗談からの返答数」になります。ツールについても尋ねられます。「Did the companion call play_sound_effect with the sound applause in `tool_calls`?」は、その返答で呼び出したツールを、名前と引数つきで読みます。数はこのコンパニオン自身の返答で数え、0 から始まり、通話をまたいで引き継がれます。判断モデル（設定 → 判断モデル）が必要です。有効なルールが待っている出来事は、ここでオフにしていても数えられます。",
  "No tracked moments yet.": "記録する出来事はまだありません。",
  "Name, e.g. Joke": "名前（例：冗談）",
  "e.g. 'Did the companion make a joke in `last_reply`?'": "例：「Did the companion make a joke in `last_reply`?」",
  "Rules": "ルール",
  "Add the examples": "例を追加",
  "Adds the example tracked moments and rules that are not in the lists yet, switched off.":
    "まだリストにない例の出来事とルールを、オフの状態で追加します。",
  "Add rule": "ルールを追加",
  "No rules yet.": "ルールはまだありません。",
  "(no advice)": "（依頼内容なし）",
  "now %s": "現在 %s",
  "Save rule": "ルールを保存",
  "e.g. Time for a joke": "例：そろそろ冗談を",
  "Wait for": "待つ長さ",
  "replies since": "返答（次の時点から）：",
  "(no wait)": "（待たない）",
  "An optional wait before this rule is looked at: so many of the companion's replies since something last happened. With two different numbers the wait is a random length between them, drawn again each time the rule fires, so rules don't come due like clockwork or all at once. A count starts at zero when it is first asked for, so nothing is overdue on the first call. When the rule fires, it waits the whole length again whether or not the companion acts on the thought. 'This rule' makes the rule look at most once every so many replies.":
    "このルールを確認するまでの待ち時間（任意）です。何かが最後に起きてから、コンパニオンがこの数だけ返答するまで待ちます。2つの数字が異なる場合、その間のランダムな長さになり、ルールが発動するたびに選び直されるので、ルールが規則的に、あるいは一斉に期限を迎えることがありません。数は最初に必要になったときに 0 から始まるので、最初の通話で期限切れになっているものはありません。ルールが発動すると、コンパニオンがその気づきを使ったかどうかにかかわらず、もう一度同じ長さだけ待ちます。「このルール」を選ぶと、ルールは最大でその返答数ごとに1回だけ確認されます。",
  "this rule last went to the coach": "このルールが最後にコーチに渡ったとき",
  "the coach last sent a thought": "コーチが最後に気づきを送ったとき",
  "tracked moment: %s": "記録する出来事：%s",
  "tool: %s": "ツール：%s",
  "(missing: %s)": "（見つかりません：%s）",
  "%s replies since %s": "%s 返答（%s から）",
  "Decided by": "判断するもの",
  "Who decides the moment has come, once the wait is over. The coach model reads the whole conversation and decides for itself - a full coach request every time the rule is looked at, so give it a wait. The decision model (Settings → Decision model) answers a yes/no question about the last few lines first - quick and cheap - and the coach only runs on the answer you pick.":
    "待ち時間が過ぎたあと、今がその時かを誰が決めるかです。コーチのモデルは会話全体を読んで自分で判断します。ルールを確認するたびにコーチへのリクエストが丸ごと1回かかるので、待ち時間を設定してください。判断モデル（設定 → 判断モデル）は、まず直近の数行について、はい／いいえの質問に答えます。速くて安価で、選んだ答えのときだけコーチが動きます。",
  "The decision model, from a question": "判断モデル（質問で判断）",
  "The coach model itself": "コーチのモデル自身",
  "coach decides": "コーチが判断",
  "when the answer is yes": "答えが「はい」のとき",
  "when the answer is no": "答えが「いいえ」のとき",
  "Ask the coach when the answer is": "コーチに渡す答え",
  "Which answer brings the coach in. 'No' suits questions about something that has been missing.":
    "どちらの答えでコーチを呼ぶかです。「いいえ」は、足りていなかったものについての質問に向いています。",
  "Yes": "はい",
  "No": "いいえ",
  "Question about the conversation": "会話についての質問",
  "A yes/no question about the last few lines of the call. Write `conversation` for those lines, `last_reply` for the companion's latest one, `tool_calls` for the tools they called in it (each with its name and arguments), and `character` for who the companion is (their name and personality). Ask about one thing that either happened or did not: a narrow question fires seldom, a broad one all the time.":
    "通話の直近の数行についての、はい／いいえの質問です。その数行は `conversation`、コンパニオンの最新の返答は `last_reply`、その返答で呼び出したツール（名前と引数つき）は `tool_calls`、コンパニオンがどんな人物か（名前と性格）は `character` と書きます。起きたか起きなかったかがはっきりする1つのことを尋ねてください。狭い質問はめったに発動せず、広い質問はいつも発動します。",
  "e.g. 'Is `conversation` at a point where something new could come in naturally?'":
    "例：「Is `conversation` at a point where something new could come in naturally?」",
  "What to ask the coach for": "コーチに依頼すること",
  "What the coach is asked to work out when this rule fires. The coach reads the companion's whole prompt, the whole conversation and the counts, then writes the companion a short thought - or nothing, if it finds no opening.":
    "このルールが発動したとき、コーチに考えてもらう内容です。コーチはコンパニオンのプロンプト全体、会話全体、数を読んだうえで、コンパニオンに短い気づきを書きます。きっかけが見つからなければ何も書きません。",
  "e.g. 'Find an opening to bring up the fishing trip again.'": "例：「Find an opening to bring up the fishing trip again.」",
  "The open coach rule is missing its question or what to ask the coach for — finish it or cancel it, then save again.":
    "開いているコーチのルールに、質問またはコーチへの依頼内容がありません。入力するかキャンセルしてから、もう一度保存してください。",
  // Reply filter (companion editor, transcript)
  "Reply filter": "返答フィルター",
  "The decision model (Settings → Decision model) reads each thing this companion is about to say and answers the yes/no questions below. A line any of them answers yes to is replaced by the filtered message: spoken in their voice on a call, written in its place in text chat. The companion is told their line was filtered, and the transcript keeps what was cut behind a marker. On a call each sentence is checked while its speech is made; in text chat, each reply as a whole. Works in text chat and on voice setups with a separate brain and voice - a speech-to-speech voice (Grok Realtime and the other realtime models) can't be filtered, as its words and audio arrive together. If the decision model doesn't answer, the line is replaced too: a line that could not be checked is not let through.":
    "判断モデル（設定 → 判断モデル）が、このコンパニオンがこれから言うことを読み、下の「はい／いいえ」の質問に答えます。どれかに「はい」と答えた発言は、フィルター時のメッセージに置き換えられます。通話ではコンパニオンの声で読み上げられ、テキストチャットではその場所に表示されます。コンパニオンには発言がフィルターされたことが伝えられ、カットされた内容はトランスクリプトのマーカーの中に残ります。通話では各文を音声の生成中にチェックし、テキストチャットでは返答全体をチェックします。テキストチャットと、頭脳と声が別になっている音声設定で使えます。音声から音声へのモデル（Grok Realtime などのリアルタイムモデル）は、言葉と音声が同時に届くためフィルターできません。判断モデルが応答しない場合も、その発言は置き換えられます。チェックできなかった発言は通しません。",
  "could not be checked": "チェックできませんでした",
  "Filter this companion's replies": "このコンパニオンの返答をフィルターする",
  "Filtered message": "フィルター時のメッセージ",
  "What a caught line becomes. Empty = 'Filtered.'": "引っかかった発言の代わりに出す言葉です。空欄 = 「Filtered.」",
  "Filters": "フィルター",
  "Adds the starter filters that are not in the list yet.": "まだリストにない初期フィルターを追加します。",
  "Add the starter filters": "初期フィルターを追加",
  "Add filter": "フィルターを追加",
  "A yes/no question about the line, e.g. 'Is it sexually explicit?'. Narrow questions work better than one broad one. To judge against a longer text - a platform's rules, say - paste it as the filter's reference text and ask e.g. 'Does it break any of the rules in the reference text?'. All filters go in one request per line.":
    "発言についての「はい／いいえ」の質問です。例：「Is it sexually explicit?」。広い質問1つより、狭い質問をいくつか並べるほうがうまくいきます。長い文章（配信プラットフォームの規約など）に照らして判断するには、それをフィルターの参考テキストに貼り付けて、例えば「Does it break any of the rules in the reference text?」と尋ねてください。すべてのフィルターは発言ごとに1回のリクエストにまとめられます。",
  "No filters yet.": "フィルターはまだありません。",
  "Name, e.g. Hate": "名前（例：Hate）",
  "e.g. 'Is it sexually explicit?'": "例：「Is it sexually explicit?」",
  "Reference text (optional)": "参考テキスト（任意）",
  "Reference text (%s characters)": "参考テキスト（%s 文字）",
  "e.g. a platform's community guidelines, pasted in": "例：配信プラットフォームのコミュニティガイドラインを貼り付け",
  "Show what the reply filter cut": "返答フィルターがカットした内容を表示",
  "Filter chat before companions read it": "コンパニオンが読む前にチャットをフィルターする",
  "When a companion reads chat, the decision model (Settings → Decision model) answers the yes/no questions below about each message and the viewer's name, and a message any of them answers yes to is dropped before the companion sees it. A message the decision model can't check is dropped too, with a warning in the call. Works with every voice, Grok Realtime included - unlike a companion's reply filter. Twitch's AutoMod and YouTube's held messages still apply first: chat they hold back never arrives here.":
    "コンパニオンがチャットを読むとき、判断モデル（設定 → 判断モデル）が各メッセージと視聴者の名前について下の「はい／いいえ」の質問に答え、どれかに「はい」と答えたメッセージはコンパニオンが見る前に取り除かれます。判断モデルがチェックできなかったメッセージも取り除かれ、通話中に警告が表示されます。コンパニオンの返答フィルターと違い、Grok Realtime を含むすべての音声で使えます。Twitch の AutoMod や YouTube の保留メッセージが先に適用されるため、それらが保留したチャットはここには届きません。",
  "A yes/no question about a viewer's message and their name, e.g. 'Does the message or the name use a slur?'. Narrow questions work better than one broad one. Each message read is checked on its own, all at once, so a read takes about as long as one check.":
    "視聴者のメッセージと名前についての「はい／いいえ」の質問です。例：「Does the message or the name use a slur?」。広い質問1つより、狭い質問をいくつか並べるほうがうまくいきます。読み取る各メッセージは個別に、同時にチェックされるので、読み取りにかかる時間はチェック1回分ほどです。",
  "1 line filtered": "1行フィルター済み",
  "%s lines filtered": "%s 行フィルター済み",
  "How many of the newest unread chat messages to add. Each read catches up: older unread chat is skipped, the way a streamer glances at chat, and no message is read twice.":
    "添える最新の未読チャットメッセージの数です。読むたびに追いつくので、それより古い未読チャットは配信者がチャットをちらっと見るときのように飛ばされ、同じメッセージが二度読まれることはありません。",
  "Latest messages to read": "読む最新メッセージ数",
  "e.g. 'Look up a random fact about fish online and share your thoughts on it, in a humorous tone.'":
    "例：「ネットで魚についてのランダムな豆知識を調べて、ユーモアたっぷりに感想を話して。」",
  "Add event": "イベントを追加",
  "This companion has chat idle events, but no live chat is set up — add a Twitch channel or a YouTube stream in Settings → Live chat.":
    "このコンパニオンにはチャットのアイドルイベントがありますが、ライブチャットが設定されていません。設定 → ライブチャット で Twitch チャンネルか YouTube 配信を追加してください。",
  "%s chat: %s": "%s チャット：%s",
  "Live chat": "ライブチャット",
  "Let companions read your stream's chat through idle events: set a companion's idle event to 'Read stream chat' on the Companions tab. Chat only connects during a call whose companion has such an event, and disconnects a minute after the call ends.":
    "アイドルイベントを通じて、コンパニオンが配信のチャットを読めるようにします。コンパニオンタブで、コンパニオンのアイドルイベントの種類を「配信チャットを読む」にしてください。チャットはそのようなイベントを持つコンパニオンとの通話中だけ接続し、通話が終わって1分後に切断します。",
  "Read anonymously - no Twitch account or token needed. Messages a moderator deletes, and everything from a user they time out or ban, are dropped before a companion reads them.":
    "匿名で読み取るので、Twitch アカウントやトークンは不要です。モデレーターが削除したメッセージや、タイムアウト・BAN されたユーザーのメッセージは、コンパニオンが読む前に取り除かれます。",
  "Twitch channel": "Twitch チャンネル",
  "channel name or twitch.tv link": "チャンネル名または twitch.tv のリンク",
  "The link (or video id) of the stream that's live right now - each new stream has a new link. Chat is checked every 20 seconds to stay inside YouTube's free daily API quota.":
    "現在ライブ中の配信のリンク（または動画 ID）です。配信ごとにリンクが変わります。YouTube の無料の1日あたり API 割り当て内に収まるよう、チャットは20秒ごとに確認します。",
  "YouTube live stream": "YouTube ライブ配信",
  "A YouTube Data API v3 key from the Google Cloud console (APIs & Services → Credentials). Stored on this machine only.":
    "Google Cloud コンソール（API とサービス → 認証情報）で作成した YouTube Data API v3 のキーです。このマシンにだけ保存されます。",
  "YouTube API key": "YouTube API キー",
  "remove": "削除",
  "Messages from these names never reach a companion - chat bots, or anyone you'd rather not hear from. Comma-separated, not case-sensitive.":
    "これらの名前からのメッセージはコンパニオンに届きません。チャットボットや、聞きたくない相手などに。カンマ区切りで、大文字と小文字は区別しません。",
  "Ignored users (comma-separated)": "無視するユーザー（カンマ区切り）",
  "A message containing any of these is dropped before a companion reads it - matched anywhere, inside words too. Comma-separated, not case-sensitive. Commands starting with ! are always skipped.":
    "これらのいずれかを含むメッセージは、コンパニオンが読む前に取り除かれます。単語の途中でも一致します。カンマ区切りで、大文字と小文字は区別しません。! で始まるコマンドは常にスキップされます。",
  "Blocked words (comma-separated)": "ブロックする語句（カンマ区切り）",

  // ── Gesture generation (Text-To-VRMA) ─────────────────────────────────
  "Gesture generation (Text-To-VRMA)": "ジェスチャー生成（Text-To-VRMA）",
  "Gesture generation": "ジェスチャー生成",
  "Lets companions invent brand-new avatar motions from a description during voice calls (generate_gesture), made by the free, open-source Text-To-VRMA app running on your computer.":
    "音声通話中に、コンパニオンが説明文からまったく新しいアバターのモーションを作れるようにします（generate_gesture）。モーションは、お使いのパソコンで動く無料のオープンソースアプリ Text-To-VRMA が生成します。",
  "Download Text-To-VRMA": "Text-To-VRMA をダウンロード",
  "In that app open Advanced settings → Local HTTP API and switch it on, then copy the address and the access token it shows into the fields below. Its local ARDY engine is free and needs no key (press \"Start engine\" in the app first); the OpenAI, Claude and Codex engines use the keys or login saved in that app.":
    "アプリ側で「詳細設定 → ローカルHTTP API」を開いて有効にし、表示されるアドレスとアクセストークンを下の欄にコピーしてください。ARDY ローカルエンジンは無料でキーも不要です（先にアプリで「エンジンを起動」を押してください）。OpenAI、Claude、Codex の各エンジンは、アプリに保存したキーまたはログインを使います。",
  "Enable gesture generation": "ジェスチャー生成を有効にする",
  "The master switch. Each companion also needs \"Gesture generation\" switched on in the Companions tab, and the tool is only offered while the app is answering.":
    "全体のスイッチです。さらに「コンパニオン」タブで各コンパニオンの「ジェスチャー生成」をオンにする必要があります。ツールはアプリが応答している間だけ提供されます。",
  "Text-To-VRMA API URL": "Text-To-VRMA API の URL",
  "The access token Text-To-VRMA shows once its Local HTTP API is enabled. Fixed per install; if you regenerate it in the app, paste the new one here.":
    "ローカルHTTP API を有効にすると Text-To-VRMA に表示されるアクセストークンです。インストールごとに固定です。アプリで再生成した場合は、新しいトークンをここに貼り付けてください。",
  "Access token": "アクセストークン",
  "•••••••• (leave blank to keep current token)": "••••••••（空欄のままなら現在のトークンを維持）",
  "engines": "エンジン",
  "key": "キー",
  "set": "設定済み",
  "What makes the motion, same choice as in the app. ARDY is NVIDIA's motion model running locally: free, a few seconds per motion on a GPU, best at full-body movement. The others have a language model write the keyframes: slower, billed by that provider (Codex uses your ChatGPT subscription).":
    "モーションを作るエンジンです。アプリ内の選択肢と同じです。ARDY はローカルで動く NVIDIA のモーション生成モデルで、無料、GPU なら1回数秒、全身の動きが得意です。その他は言語モデルがキーフレームを書く方式で、時間がかかり、各プロバイダーの料金がかかります（Codex は ChatGPT のサブスクリプション枠を使います）。",
  "Engine": "エンジン",
  "ARDY local engine (free)": "ARDY ローカルエンジン（無料）",
  "Codex (ChatGPT subscription)": "Codex（ChatGPT サブスクリプション）",
  "Optionally let a language model read the description first and split it into steps for ARDY (\"run, then jump\"). None sends the description straight to ARDY: fastest, no key needed.":
    "必要に応じて、言語モデルに先に説明文を読ませ、ARDY 向けの手順に分割させます（「走ってからジャンプ」など）。「なし」は説明文をそのまま ARDY に送ります。最速で、キーも不要です。",
  "ARDY planner": "ARDY のプランナー",
  "None (fastest)": "なし（最速）",
  "Fast keeps the model's thinking and keyframe count down and skips the second review pass, the right choice mid-conversation. Quality thinks longer.":
    "「速度優先」はモデルの推論量とキーフレーム数を抑え、2回目の見直しを省きます。会話中はこれが向いています。「品質優先」はより長く考えます。",
  "Speed": "速度",
  "Fast": "速度優先",
  "Balanced": "バランス",
  "Quality": "品質優先",
  "Model id for the chosen engine or planner, as you would pick it in the app. Empty = the app's default.":
    "選んだエンジンまたはプランナーで使うモデル ID です。アプリで選ぶものと同じです。空欄ならアプリの既定値を使います。",
  "Model (optional)": "モデル（任意）",
  "Rexclaw in Docker or WSL while Text-To-VRMA runs on Windows? The app only listens on 127.0.0.1, so it has to be on the same machine as the Rexclaw server (the desktop app and run.bat are). Generated motions land in data/assets/generated/text_to_vrma/ and show up in every avatar's Library picker.":
    "Rexclaw を Docker や WSL で動かし、Text-To-VRMA は Windows 側で動かしていますか？ アプリは 127.0.0.1 でしか待ち受けないため、Rexclaw サーバーと同じマシン上にある必要があります（デスクトップアプリと run.bat なら同じマシンです）。生成したモーションは data/assets/generated/text_to_vrma/ に保存され、すべてのアバターの「ライブラリ」に表示されます。",
  "Lets the companion invent brand-new avatar motions from a description during voice calls (generate_gesture), for anything its gesture list doesn't cover. Made by the free Text-To-VRMA app running on your computer: connect it and switch it on in Settings → Gesture generation. The tool is only offered while that app's local API is answering. Motions are saved to data/assets/generated/text_to_vrma/ and can be added to an avatar's custom gestures from the Library picker.":
    "音声通話中に、コンパニオンが説明文からまったく新しいアバターのモーションを作れるようにします（generate_gesture）。ジェスチャー一覧にない動きに使います。モーションは、お使いのパソコンで動く無料アプリ Text-To-VRMA が生成します。「設定 → ジェスチャー生成」で接続して有効にしてください。ツールは、そのアプリのローカル API が応答している間だけ提供されます。モーションは data/assets/generated/text_to_vrma/ に保存され、「ライブラリ」からアバターのカスタムジェスチャーに追加できます。",
  "MIT, Kiratchi. The separate app that makes the generate_gesture motions over its local HTTP API. Not bundled: you install and run it yourself.":
    "MIT、Kiratchi。ローカル HTTP API 経由で generate_gesture のモーションを生成する別アプリです。同梱はしていません。ご自身でインストールして起動します。",

  // ── Companion tool tooltips ──
  "Third Party Integration Tools": "サードパーティ連携ツール",
  "Tools that need a separate app running on your computer. Each is only offered to the companion while that app is connected.":
    "お使いのパソコンで別のアプリを起動しておく必要があるツールです。それぞれ、そのアプリが接続されている間だけコンパニオンに提供されます。",
  "Tool cooldowns": "ツールのクールダウン",
  "Tool cooldowns (%s)": "ツールのクールダウン（%s）",
  "Optional: make this companion wait before it can use a tool again. One list of every tool it has, each with its own cooldown.":
    "任意：このコンパニオンが同じツールをもう一度使えるまでの待ち時間を設定します。持っているツールがすべて一覧で表示され、それぞれにクールダウンを設定できます。",
  "Make this companion wait before it can use a tool again. A call made during the wait isn't run: the companion is told the tool is on cooldown and how long is left. Leave a tool empty for no cooldown. Applies from the next call or message once saved, and isn't included in companion exports.":
    "このコンパニオンが同じツールをもう一度使えるまでの待ち時間を設定します。待ち時間中の呼び出しは実行されず、コンパニオンにはツールがクールダウン中であることと残り時間が伝えられます。空欄のツールにはクールダウンがありません。保存後、次の通話またはメッセージから適用されます。コンパニオンのエクスポートには含まれません。",
  "Web search, X search, code execution and remote MCP servers are run by the brain's provider, not the app, so they can't have a cooldown.":
    "ウェブ検索、X 検索、コード実行、リモート MCP サーバーはアプリではなく頭脳のプロバイダー側で動くため、クールダウンを設定できません。",
  "Could not load the tools.": "ツールを読み込めませんでした。",
  "This companion has no tools switched on.": "このコンパニオンにはオンになっているツールがありません。",
  "not offered right now": "現在は提供されていません",
  "calls only": "通話のみ",
  "text chat only": "テキストチャットのみ",
  "Cooldown for %s": "%s のクールダウン",
  "Unit": "単位",
  "seconds": "秒",
  "Clear all": "すべてクリア",
  "When ANOTHER companion texts this one (affects text_companion), let this one use its own tools (memory, pictures, delegated tasks, Minecraft, MCP servers) while writing the reply — so a companion can ask this one to do something it isn't equipped for itself. Two things to know: the sender waits for the whole reply, so a slow tool here is silence in their live call, and anything generated lands in this companion's own chat and the library rather than coming back to the sender. Turn it off for a companion whose tools are slow or expensive.":
    "「別の」コンパニオンがこのコンパニオンにテキストを送ってきたとき（text_companion に影響）、返信を書く間にこのコンパニオン自身のツール（メモリ、画像、委任タスク、Minecraft、MCP サーバー）を使えるようにします。これにより、あるコンパニオンが自分ではできないことをこのコンパニオンに頼めます。注意点が 2 つあります。送信側は返信全体を待つため、ここでツールが遅いと相手のライブ通話が無音になります。また、生成されたものは送信側には戻らず、このコンパニオン自身のチャットとライブラリに保存されます。ツールが遅い、または高コストなコンパニオンではオフにしてください。",
  "Let this companion use tools when texted": "テキストを受け取ったときにツールを使えるようにする",
  "Locomotion tools": "移動ツール",
  "Lets the companion walk about on its own during voice calls (move_around): come right up close to you, step back to its usual spot, wander or pace a little, follow your view as you move the camera, and turn to face you. Recommended only with a 3D scene background, where there is a room to move through. Not offered in group calls.":
    "音声通話中に、コンパニオンが自分で歩き回れるようにします（move_around）。すぐそばまで近づく、いつもの位置に戻る、少し歩き回る、行ったり来たりする、カメラを動かすとついてくる、あなたの方を向く、といった動きができます。歩ける部屋がある 3D シーンの背景でのみおすすめします。グループ通話では提供されません。",

  // ── Gesture zoom-out ──
  "Zoom out for manual gestures in face view": "顔ビューで手動ジェスチャー中にズームアウトする",
  "The camera pulls out while a gesture plays, so it is not out of shot, then eases back in. Only for gestures someone chose (the companion's own, or the trigger buttons), not the automated ones above.":
    "ジェスチャーの再生中はカメラが引いて画面の外に出ないようにし、終わるとゆっくり元に戻ります。対象は誰かが選んだジェスチャー（コンパニオン自身によるもの、またはトリガーボタン）だけで、上の自動ジェスチャーは含みません。",
  "Pulls the camera out while a chosen gesture plays (the companion's own, or a manual trigger), so the body is in shot, and eases back in afterwards. The automated ones above never move the camera.":
    "選ばれたジェスチャー（コンパニオン自身によるもの、または手動トリガー）の再生中にカメラを引いて体が映るようにし、終わるとゆっくり元に戻します。上の自動ジェスチャーではカメラは動きません。",
  "Act out slow tools on calls": "通話中、時間のかかるツールを演じる",
  "While one slow tool runs on a call, the companion acts it out until the result is back: a phone to text another companion, a ball of light for a new background, a palette and brush for a picture, a camera frame for a video, a holographic keyboard for a computer task. Their own gestures always come first.":
    "通話中に時間のかかるツールがひとつ実行されている間、結果が戻るまでコンパニオンがそれを演じます。別のコンパニオンへのメッセージにはスマホ、新しい背景には光の玉、画像にはパレットと筆、動画にはカメラのフレーム、パソコン作業にはホログラムのキーボード。コンパニオン自身のジェスチャーが常に優先されます。",
  "While one slow tool runs on a call, they act it out until the result is back: a phone to text someone, a ball of light for a new background, a brush for a picture.":
    "通話中に時間のかかるツールがひとつ実行されている間、結果が戻るまでそれを演じます。メッセージにはスマホ、新しい背景には光の玉、画像には筆。",

  // ── Library animation picker ──
  "Library animations": "ライブラリのアニメーション",
  "Play any animation from the shared asset library once, even if it is not one of this avatar's gestures":
    "共有アセットライブラリ内の任意のアニメーションを1回再生します。このアバターのジェスチャーに含まれていないものも再生できます",

  // ── Gaps found by a full _t() audit (2026-09-18) ──
  "Unsaved changes": "未保存の変更",
  "You have unsaved changes on this tab. Save them before leaving?":
    "このタブには未保存の変更があります。移動する前に保存しますか？",
  "loops": "ループ",
  "from ±": "最小 ±",
  "Speaks first on voice calls": "音声通話で先に話し始める",
  "When you resume a conversation, a dated note tells the companion when the two of you last spoke and how long ago that was, so it can pick up naturally after hours or days instead of mid-sentence - and a companion who speaks first opens with the time of day in mind. The note is visible in the transcript.":
    "会話を再開すると、前回いつ話したか、それからどれくらい経ったかを日付つきのメモでコンパニオンに伝えます。数時間後や数日後でも、話の途中からではなく自然に再開できます。先に話し始める設定のコンパニオンは、時間帯を踏まえて話し始めます。メモはトランスクリプトに表示されます。",
  "•••••••• (leave blank to keep current header)": "••••••••（空欄のままなら現在のヘッダーを維持）",

  // ── Stage (karaoke) ─────────────────────────────────────────────────
  "Stage: your companion sings and dances to a song, karaoke style": "ステージ：コンパニオンがカラオケのように歌って踊ります",
  "Hide the stage": "ステージを閉じる",
  "Songs (perform_song)": "歌（perform_song）",
  "Lets the companion perform a song on the karaoke stage during a voice call (perform_song): the backing plays, they sing and dance, and the lyrics roll on screen. It offers only the songs they have already learned in their current singing voice (Teach on the Stage panel), so nothing is rendered during the call. The call stays connected while the song plays.":
    "音声通話中に、コンパニオンがカラオケステージで曲を披露できるようにします（perform_song）。伴奏が流れ、歌って踊り、歌詞が画面に流れます。今の歌声ですでに覚えた曲（ステージパネルの「教える」）だけを選べるので、通話中に音声を生成することはありません。曲の間も通話はつながったままです。",
  "They": "コンパニオン",
  "Import failed.": "インポートに失敗しました。",
  "Upload failed.": "アップロードに失敗しました。",
  "Delete the song '%s'? Every voice that learned it forgets it too; recordings are kept.":
    "曲「%s」を削除しますか？ 覚えた声もすべて忘れます。録音は残ります。",
  "Stage": "ステージ",
  "Built-in": "内蔵",
  "%s knows this one": "%s はこの曲を歌えます",
  "Written by a companion": "コンパニオン作",
  "duet": "デュエット",
  "%s sings": "%s が歌う",
  "They sing and dance; turn on scoring below to sing along.": "コンパニオンが歌って踊ります。一緒に歌うなら下の採点をオンに。",
  "Duet": "デュエット",
  "They sing part one, you sing part two.": "コンパニオンがパート1、あなたがパート2を歌います。",
  "You take turns: every other line is yours.": "交互に歌います。1行おきにあなたの番です。",
  "You sing": "あなたが歌う",
  "Karaoke for you: the backing plays, they dance, your singing is scored.": "あなたのカラオケ：伴奏が流れ、コンパニオンが踊り、あなたの歌が採点されます。",
  "Each lyric line is spoken in their voice (xAI text-to-speech, billed per character) and re-sung onto the melody. Takes a minute or two; done once per voice.":
    "歌詞を1行ずつコンパニオンの声で読み上げ（xAI の音声合成、文字数課金）、メロディに乗せて歌い直します。1〜2分かかります。声ごとに1回だけです。",
  "Teach %s this song": "%s にこの曲を教える",
  "Singing line %s of %s": "%s / %s 行目を歌っています",
  "Speaking the lyrics: %s of %s lines": "歌詞を読み上げ中：%s / %s 行",
  "Perform": "披露する",
  "Stop": "停止",
  "Dance to the beat: the built-in dances and yours, warped onto the music's beats; quiet passages get a gentle groove instead.":
    "ビートに合わせて踊ります。内蔵のダンスとあなたのダンスを曲の拍に合わせ、静かなところでは軽くリズムに乗ります。",
  "Cut between close-ups, waist shots and wide shots on the bar lines, like a music show.":
    "音楽番組のように、小節の頭でアップ・バストショット・引きのショットを切り替えます。",
  "Stage camera": "ステージカメラ",
  "Songs": "曲",
  "Choose": "選ぶ",
  "Add songs": "曲を追加",
  "%s knows": "%sが歌える",
  "By companions": "コンパニオン作",
  "Imported": "インポート",
  "Search by title or artist": "曲名やアーティストで検索",
  "Sort": "並べ替え",
  "A to Z": "名前順",
  "Newest first": "新しい順",
  "No songs match.": "該当する曲がありません。",
  "No songs yet: add one on the Add songs tab.": "まだ曲がありません。「曲を追加」タブから追加してください。",
  "No dances of your own yet; the built-in ones always join in.": "自分のダンスはまだありません。内蔵のダンスはいつでも使われます。",
  "No song chosen yet.": "まだ曲が選ばれていません。",
  "Choose song…": "曲を選ぶ…",
  "Stop the song": "曲を止める",
  "Your companion sings and dances on the desktop, with the lyrics under them.": "コンパニオンがデスクトップで歌って踊り、その下に歌詞が表示されます。",
  "They sing and dance on your desktop.": "デスクトップで歌って踊ります。",
  "Options": "オプション",
  "Note bars": "音程バー",
  "Show the melody as bars scrolling above the avatar, with your pitch when your singing is scored.": "アバターの上にメロディーをバーで流して表示します。歌を採点しているときは、あなたの音程も表示します。",
  "Listen to your singing through the mic and score it like UltraStar: in tune within the difficulty's range, any octave. Headphones help: the speakers leak into the mic.":
    "マイクであなたの歌を聴き、UltraStar のように採点します。難易度の範囲内で音程が合っていれば、オクターブは問いません。スピーカーの音がマイクに入るので、ヘッドホンがおすすめです。",
  "Score my singing": "自分の歌を採点",
  "How close to the note counts: easy ±2 semitones, medium ±1, hard exact":
    "どこまで音程が合えば正解か：かんたん ±2 半音、ふつう ±1、むずかしい ぴったり",
  "Easy": "かんたん",
  "Hard": "むずかしい",
  "Their voice": "歌声の音量",
  "Re-arrange the backing in another style (the singing stays)": "伴奏を別のスタイルでアレンジし直します（歌声はそのまま）",
  "Style…": "スタイル…",
  "Mix their singing with the backing into one recording, listed under History → Recordings":
    "歌声と伴奏を1つの録音にまとめ、履歴 → 録音 に追加します",
  "Save recording": "録音を保存",
  "Sing it again in their voice (the result differs a little every time)": "もう一度その声で歌い直します（毎回少しずつ変わります）",
  "Delete song": "曲を削除",
  "UltraStar songs: pick the .txt together with its audio (and its instrumental, if the song has one). Charts for thousands of songs are shared by the UltraStar community; the audio is your own.":
    "UltraStar の曲：.txt と音声ファイル（インストがあればそれも）を一緒に選びます。何千曲もの譜面が UltraStar コミュニティで共有されています。音声はご自身のものを使ってください。",
  "What to do with the original singer on a full mix": "原曲の歌声が入った音源の扱い",
  "Use the instrumental if included": "インストがあればそれを使う",
  "Reduce the original vocals (centre cut)": "原曲のボーカルを抑える（センターカット）",
  "Keep the audio as it is": "音声をそのまま使う",
  "Import UltraStar song…": "UltraStar の曲をインポート…",
  "Dances": "ダンス",
  "MMD motions (.vmd) and VRM animations (.vrma). Link an MMD dance to the song it was made for and it plays in sync, start to finish; unlinked dances join the mix for every song.":
    "MMD モーション（.vmd）と VRM アニメーション（.vrma）。MMD のダンスを作られた曲に紐付けると、最初から最後まで同期して踊ります。紐付けないダンスはすべての曲で組み合わせて使われます。",
  "The song this dance was made for": "このダンスが作られた曲",
  "Any song": "すべての曲",
  "Delete dance": "ダンスを削除",
  "Where the dance's first frame falls on the song, in milliseconds (MMD dances often start a few seconds in)":
    "ダンスの最初のフレームが曲のどこに来るか（ミリ秒）。MMD のダンスは数秒後から始まることがよくあります",
  "Offset ms": "オフセット（ms）",
  "How far below horizontal the MMD model's arms rest (the standard Miku model: 30°). Raise it if the arms float, lower it if they cross the body.":
    "MMD モデルの基本姿勢で腕が水平から何度下がっているか（標準のミクモデル：30°）。腕が浮くなら大きく、体にめり込むなら小さくします。",
  "Arm angle": "腕の角度",
  "Add dance…": "ダンスを追加…",
  "UltraStar-style score: 9000 for notes sung in tune, 1000 for whole lines": "UltraStar 式の採点：音程の合った音符で 9000 点、行ごとのボーナスで 1000 点",
  "Singing failed.": "歌えませんでした。",
  "They haven't learned this song yet.": "まだこの曲を覚えていません。",
  "Microphone unavailable, so your singing is not scored.": "マイクが使えないため、歌は採点されません。",
  "Karaoke stage": "カラオケステージ",
  "Synced lyrics for songs imported from a link or a video.": "リンクや動画から取り込んだ曲の同期歌詞。",
  "Voice Lab (optional download)": "ボイスラボ（オプションのダウンロード）",
  "MIT. Trains the singing voice profiles, re-sings vocals in them and separates songs into music and vocals (audio-separator models).":
    "MIT。歌声プロファイルを学習し、その声でボーカルを歌い直し、曲を音楽とボーカルに分離します（audio-separator のモデル）。",
  "MIT. Times the lyrics of imported songs and scores voice checkpoints.": "MIT。取り込んだ曲の歌詞のタイミングを取り、声のチェックポイントを採点します。",
  "Unlicense. Fetches songs from links.": "Unlicense。リンクから曲を取得します。",
  "MIT. Searches the web for companions whose brain has no web search of its own. The way it is built follows Hermes Agent (Nous Research, MIT).":
    "MIT。自前のウェブ検索を持たない頭脳のコンパニオンのためにウェブを検索します。作り方は Hermes Agent（Nous Research、MIT）にならっています。",
  "MIT / Apache-2.0. Sets up the Voice Lab's own Python environment.": "MIT / Apache-2.0。ボイスラボ専用の Python 環境を用意します。",
  // ── Voice Lab ────────────────────────────────────────────────────────
  "Voice Lab (singing voices)": "ボイスラボ（歌声）",
  "An optional engine for the karaoke stage. It trains a singing voice from recordings you upload, so a companion sings in that voice, and it turns songs from links or videos into karaoke: the music, the original singer's vocal (which the voice re-sings) and the lyrics. It runs on your own computer; an NVIDIA graphics card makes it fast.":
    "カラオケステージ用のオプションのエンジンです。アップロードした録音から歌声を学習し、コンパニオンがその声で歌えるようにします。また、リンクや動画の曲を、伴奏・元の歌手のボーカル（学習した声で歌い直します）・歌詞に分けてカラオケにします。お使いのコンピューター上で動き、NVIDIA のグラフィックカードがあると高速です。",
  "Install the Voice Lab": "ボイスラボをインストール",
  "The Voice Lab is not available on macOS: its voice engine has no Mac version. The built-in singing still works.":
    "ボイスラボは macOS では利用できません（音声エンジンに Mac 版がないため）。内蔵の歌声はそのまま使えます。",
  "About %s GB download and disk space, kept in the app's data folder.": "約 %s GB のダウンロードとディスク容量が必要です（アプリのデータフォルダーに保存）。",
  "NVIDIA graphics card found: it installs the fast (CUDA) version.": "NVIDIA のグラフィックカードが見つかりました。高速な CUDA 版をインストールします。",
  "No NVIDIA graphics card found: it installs the CPU version, which works but trains voices very slowly.": "NVIDIA のグラフィックカードが見つかりません。CPU 版をインストールします。動作はしますが、声の学習はとても遅くなります。",
  "Running on %s": "%s で実行中",
  "Installed; starts by itself when needed": "インストール済み。必要なときに自動で起動します",
  "Delete the engine and its models from the data folder. Voice profiles need it to sing.": "エンジンとモデルをデータフォルダーから削除します。歌声プロファイルで歌うにはエンジンが必要です。",
  "Remove the Voice Lab? Its engine, models and trained voices are deleted; companions go back to the built-in singing.":
    "ボイスラボを削除しますか？ エンジン、モデル、学習した声が削除され、コンパニオンは内蔵の歌唱に戻ります。",
  "Singing voice profiles": "歌声プロファイル",
  "Upload clean recordings of one voice (speech or singing, no music or other voices), ideally 10 to 30 minutes in total; singing in the mix helps the high notes. Only use a voice you have the right to use. Training runs in the background: about 18 seconds per round (epoch) for 5 minutes of audio on an RTX 3070, so a 20-minute voice at 200 rounds takes about 4 hours. The best checkpoint is picked by how clearly it still says the words.":
    "1人の声のクリーンな録音（話し声または歌声。音楽や他の声は入れない）をアップロードします。合計10〜30分が理想で、歌声が含まれると高音がよくなります。使う権利のある声だけを使ってください。学習はバックグラウンドで行われ、RTX 3070 で5分の音声なら1ラウンド（エポック）約18秒、20分の声を200ラウンドなら約4時間かかります。最良のチェックポイントは、言葉をどれだけはっきり発音できるかで自動的に選ばれます。",
  "Ready · %s min of audio · epoch %s": "準備完了 · 音声 %s 分 · エポック %s",
  "Training": "学習中",
  "Stopped at %s when the app closed · ↻ carries on": "アプリ終了により %s で停止 · ↻ で続きから",
  "Carry on training from the last checkpoint": "最後のチェックポイントから学習を続ける",
  "Train again from the start, on the recordings it has": "今ある録音で最初から学習し直す",
  "Add more recordings and train again": "録音を追加してもう一度学習",
  "Delete this voice": "この声を削除",
  "Delete the voice '%s'? Songs it sang are forgotten too.": "声「%s」を削除しますか？ その声で歌った曲も忘れます。",
  "Word errors by checkpoint:": "チェックポイントごとの単語誤り率:",
  "New voice name": "新しい声の名前",
  "e.g. Eve": "例: Eve",
  "More rounds learn the voice more closely and take longer. The RVC project suggests 200 for clean recordings, and 20 to 30 for noisy ones.": "ラウンドを増やすほど声をより忠実に学習しますが、時間がかかります。RVC プロジェクトの目安は、クリーンな録音なら200、ノイズの多い録音なら20〜30です。",
  "Epochs": "エポック",
  "Choose recordings and train": "録音を選んで学習",
  "Starting": "開始中",
  "A voice profile from the Voice Lab (Settings) makes them sing in that voice; the built-in engine re-sings their speaking voice.":
    "ボイスラボ（設定）の歌声プロファイルを選ぶとその声で歌います。内蔵エンジンは話し声を歌声に変えます。",
  "Singing voice": "歌声",
  "from a link or video": "リンク・動画から",
  "Songs from a link or video are sung through a voice profile: pick one under Singing voice (train one in Settings → Voice Lab). You can still sing it yourself.":
    "リンクや動画の曲は歌声プロファイルで歌います。「歌声」で選んでください（設定 → ボイスラボで学習できます）。自分で歌うこともできます。",
  "Their voice profile re-sings the original singer's vocal. Takes about a minute.": "歌声プロファイルが元の歌手のボーカルを歌い直します。約1分かかります。",
  "Each lyric line is spoken in their voice (xAI text-to-speech, billed per character), sung onto the melody and re-sung by their voice profile. Takes a minute or two.":
    "歌詞を1行ずつその声で読み上げ（xAI の音声合成、文字数課金）、メロディに乗せ、歌声プロファイルで歌い直します。1〜2分かかります。",
  "Re-singing in the profile voice (%s%)": "プロファイルの声で歌い直し中（%s%）",
  "From a link or a video": "リンクまたは動画から",
  "Paste a link to a song (YouTube and most video or music sites) or pick a video or audio file. The Voice Lab separates the music from the singer, finds the lyrics (LRCLIB, or by listening) and charts the melody; a voice profile then sings it in place of the original singer. Only use songs you have the right to use: downloading from YouTube is against its Terms of Service unless the video allows it.":
    "曲のリンク（YouTube やほとんどの動画・音楽サイト）を貼り付けるか、動画・音声ファイルを選びます。ボイスラボが音楽と歌声を分け、歌詞を探し（LRCLIB、または聞き取り）、メロディを譜面にします。その後、歌声プロファイルが元の歌手の代わりに歌います。使う権利のある曲だけを使ってください。YouTube からのダウンロードは、動画が許可していない限り利用規約違反です。",
  "Video or audio file…": "動画・音声ファイル…",
  "Needs the Voice Lab: install it in Settings → Voice Lab.": "ボイスラボが必要です。設定 → ボイスラボでインストールしてください。",
  "UltraStar songs": "UltraStar の曲",
  "Modified BSD (WORLD), MIT (pyworld). Analyses a companion's spoken lyrics and re-sings them onto the melody.":
    "修正 BSD（WORLD）、MIT（pyworld）。コンパニオンが読み上げた歌詞を分析し、メロディに乗せて歌い直します。",
  "Extensions": "拡張機能",
  "Add-ons that live outside the app: each is a folder with a plugin.json. Put them in %s, or list other folders below. Extensions load when Rexclaw starts, so changes here apply after a restart. Only install extensions you trust: they run with the same access as the app.":
    "アプリ本体の外にあるアドオンです。それぞれ plugin.json を含むフォルダです。%s に置くか、下に別のフォルダを指定してください。拡張機能は Rexclaw の起動時に読み込まれるため、ここでの変更は再起動後に反映されます。拡張機能はアプリと同じ権限で動作するので、信頼できるものだけを入れてください。",
  "No extensions found.": "拡張機能は見つかりませんでした。",
  "Running": "実行中",
  "Loads after a restart": "再起動後に読み込まれます",
  "Turns off after a restart": "再起動後にオフになります",
  "Open": "開く",
  "Extra extension folders (one per line)": "追加の拡張機能フォルダ（1 行に 1 つ）",
  "e.g. C:\\Users\\me\\my-extensions": "例: C:\\Users\\me\\my-extensions",
  "Save folders": "フォルダを保存",
  "Restart Rexclaw to apply the changes.": "変更を反映するには Rexclaw を再起動してください。",
  "Download %s": "%s をダウンロード",

  // ── Manga Diary (History → Manga) ─────────────────────────────────────
  "Manga": "漫画",
  "Manga Diary": "漫画日記",
  "Turn an episode of a conversation into a manga page starring your companion. Episodes are the chapters your companions' memory already keeps: each compaction rolls a stretch of conversation into one. The storyboard is written from that stretch alone, then your companion poses for every panel and the photos are inked into screentone art and lettered.":
    "会話のエピソードをコンパニオン主演の漫画ページにします。エピソードはコンパニオンの記憶がすでに持っている章で、圧縮のたびに会話のひと区切りが 1 つのエピソードになります。その区切りだけからネームを作り、コンパニオンが各コマのポーズを取り、その写真をスクリーントーンの線画に仕上げて写植します。",
  "Search episodes…": "エピソードを検索…",
  "Since the last episode": "前回のエピソード以降",
  "Latest conversation": "最新の会話",
  "%s messages": "%s 件のメッセージ",
  "Episode": "エピソード",
  "1 page drawn": "1 ページ描画済み",
  "%s pages drawn": "%s ページ描画済み",
  "%s pages": "%s ページ",
  "Page": "ページ",
  "Page %s": "%s ページ",
  "Download": "ダウンロード",
  "Page %s of %s": "%s / %s ページ",
  "Page %s of %s · panel %s of %s": "%s / %s ページ · %s / %s コマ",
  "Page subtitle (optional)": "ページのサブタイトル（任意）",
  "Remove this page": "このページを削除",
  "Continuing \"%s\" after page %s: the storyboard picks up where it left off.":
    "「%s」の %s ページ目の続き：ネームは前回の続きから始まります。",
  "Start a new chapter instead": "代わりに新しい章を始める",
  "Continue the chapter": "章の続きを描く",
  "Cast (optional): other companions who took part, up to %s": "キャスト（任意）：登場した他のコンパニオン（最大 %s 人）",
  "What they wear now": "今の衣装",
  "Newest conversation first": "会話の新しい順",
  "One episode": "1 エピソード",
  "Combine episodes": "エピソードをまとめる",
  "Your own script": "自分の脚本",
  "%s episodes ticked, read together oldest first": "%s 件のエピソードを選択（古い順にまとめて読みます）",
  "Tick the episodes to read together.": "まとめて読むエピソードにチェックを入れてください。",
  "Write or paste the story you want drawn: who says what, what happens, where. Name the speakers, e.g.\nEve: You made pancakes? From scratch?\nYou: Every single one.":
    "漫画にしたい話を書くか貼り付けてください（誰が何を言い、何が起き、どこで）。話し手の名前を書いてください。例：\nイヴ：パンケーキ作ったの？一から？\nあなた：全部ね。",
  "Your outfit": "あなたの衣装",
  "Usual": "いつもの",
  "%s's outfit": "%s の衣装",
  "Cast outfit": "キャストの衣装",
  "Inking page %s…": "%s ページ目をペン入れ中…",
  "The %s page(s) finished before this were saved.": "それまでに仕上がった %s ページは保存されています。",
  "See the saved pages": "保存したページを見る",
  "Up to %s pages: the storyboard stops sooner if the episode runs out of moments. The photoshoot takes about %s minutes; each page is saved as soon as it's done.":
    "最大 %s ページ：エピソードの場面が尽きればネームはそこで終わります。撮影は約 %s 分で、各ページは仕上がり次第保存されます。",
  "Recently drawn first": "描いた新しい順",
  "Show %s in this panel": "このコマに %s を描く",
  "%s's face": "%s の表情",
  "Setting up the group shot…": "集合ショットを準備中…",
  "Pose this page's storyboard again, in today's scene (painted art is reused)":
    "このページのネームを今のシーンで撮り直す（描いた絵は再利用）",
  "Storyboard more pages of this episode, picking up after the last one":
    "このエピソードの続きのページを、最後のページの後からネームにする",
  "Nothing matches.": "一致するものがありません。",
  "Pick an episode above, or write the page yourself.": "上からエピソードを選ぶか、ページを自分で書いてください。",
  "Write it yourself": "自分で書く",
  "Start from a blank storyboard and write every panel yourself: no episode, no model call":
    "白紙のネームから始めて、すべてのコマを自分で書きます（エピソードもモデル呼び出しも不要）",
  "Chapter title": "章タイトル",
  "Untitled": "無題",
  "Panel %s": "%s コマ目",
  "Remove this panel": "このコマを削除",
  "Add a panel": "コマを追加",
  "Shot": "ショット",
  "Angle": "アングル",
  "Face": "表情",
  "Pose": "ポーズ",
  "Symbol": "漫符",
  "Effect": "効果",
  "Size": "大きさ",
  "Your face": "あなたの表情",
  "Caption (optional)": "ナレーション（任意）",
  "What they say": "セリフ",
  "Remove this balloon": "このフキダシを削除",
  "Balloon": "フキダシ",
  "Sound effect (optional)": "描き文字（任意）",
  "speech": "通常",
  "shout": "叫び",
  "thought": "心の声",
  "whisper": "ささやき",
  "Art": "作画",
  "Live photoshoot": "ライブ撮影",
  "Photoshoot in painted scenes": "描いた背景で撮影",
  "Illustrated panels": "イラストで描くコマ",
  "Your companion poses in their current scene. No extra cost.": "コンパニオンが今のシーンでポーズを取ります。追加料金はかかりません。",
  "Each panel's setting is painted and your companion poses in it: one image per panel, made and billed by the image provider picked in Settings → Image and video generation.":
    "各コマの背景が描かれ、コンパニオンがその中でポーズを取ります。1 コマにつき画像 1 枚で、設定 → 画像・動画の生成 で選んだ画像プロバイダーが生成・請求します。",
  "Every panel is drawn from the outfit's portrait: one image per panel, made and billed by the image provider picked in Settings → Image and video generation. A panel it can't draw is photographed instead.":
    "衣装のポートレートから各コマが描かれます。1 コマにつき画像 1 枚で、設定 → 画像・動画の生成 で選んだ画像プロバイダーが生成・請求します。描けなかったコマは代わりに撮影します。",
  "This conversation was long, so only its most recent part was read.": "会話が長いため、最近の部分だけを読みました。",
  "Page outfit": "ページの衣装",
  "Scene": "シーン",
  "Action": "動作",
  "Painting with the image generator… %s of %s": "画像ジェネレーターで作画中… %s / %s",
  "Changing into %s…": "%s に着替え中…",
  "%s panel(s) couldn't be painted, so they're photographed instead.": "%s コマは描けなかったため、代わりに撮影します。",
  "%s scene(s) couldn't be painted and keep the usual backdrop.": "%s コマの背景は描けなかったため、いつもの背景のままです。",
  "Show you in this panel beside %s": "このコマで %s の隣にあなたを描く",
  "with you": "あなたと",
  "Your avatar (optional)": "あなたのアバター（任意）",
  "An avatar that plays you in Manga Diary pages: it stands beside your companion in the photoshoot, and its portrait is your likeness in panels drawn by the image generator.":
    "漫画日記であなたを演じるアバターです。撮影ではコンパニオンの隣に立ち、画像ジェネレーターで描くコマではそのポートレートがあなたの姿になります。",
  "Panel art": "コマの絵",
  "Search by manga title…": "漫画のタイトルで検索…",
  "Show the panel art of one manga: type part of its title, or pick it from the list": "1 つの漫画のコマの絵だけを表示します。タイトルの一部を入力するか、リストから選んでください",
  "No panel art matches.": "一致するコマの絵がありません。",
  "The pictures the image generator made for the panels of your saved pages": "保存したページのコマ用に画像ジェネレーターが作った絵",
  "page %s, panel %s": "%s ページ・コマ %s",
  "Open its page": "そのページを開く",
  "It is also the body you walk scenes in with the call's movement mode \"Walk as me\".":
    "通話の移動モード「自分で歩く」でシーンを歩くときの体にもなります。",
  "None: you stay off-panel": "なし（あなたはコマの外）",
  "Main outfit": "メインの衣装",
  "No conversations yet. Talk or chat with a companion first.": "まだ会話がありません。まずコンパニオンと話してみてください。",
  "Format": "形式",
  "Style": "スタイル",
  "Full page (4–6 panels)": "1 ページ（4〜6 コマ）",
  "4-koma strip": "4 コマ漫画",
  "Black & white screentone": "白黒スクリーントーン",
  "Colour": "カラー",
  "Focus (optional)": "焦点（任意）",
  "e.g. the part where we planned the trip": "例: 旅行の計画を立てたところ",
  "Writing the storyboard…": "ネームを作成中…",
  "Write storyboard": "ネームを作る",
  "Rewrite storyboard": "ネームを作り直す",
  "Could not write the storyboard": "ネームを作成できませんでした",
  "Could not load the manga pages": "漫画ページを読み込めませんでした",
  "Start the photoshoot": "撮影を始める",
  "Edit any line before the shoot. %s will pose on the Voice tab; it takes about two seconds a panel.":
    "撮影前にセリフを自由に編集できます。%s がボイスタブでポーズを取ります（1 コマ約 2 秒）。",
  "Pages": "ページ",
  "No pages yet. Your first one is a storyboard away.": "まだページがありません。ネームを作れば 1 ページ目です。",
  "Delete the manga page \"%s\"?": "漫画ページ「%s」を削除しますか？",
  "Could not delete the page": "ページを削除できませんでした",
  "Re-shoot": "撮り直す",
  "Manga photoshoot": "漫画の撮影",
  "Getting %s ready…": "%s の準備中…",
  "Panel %s of %s": "%s / %s コマ",
  "Open in the gallery": "ギャラリーで開く",
  "Close-up": "クローズアップ",
  "Bust shot": "バストショット",
  "Waist shot": "ウエストショット",
  "Full body": "全身",
  "Wide shot": "ロングショット",
  "front": "正面",
  "three-quarter left": "左斜め",
  "three-quarter right": "右斜め",
  "low angle": "あおり",
  "high angle": "俯瞰",
  "dutch angle": "ダッチアングル",
  "The companion's avatar did not load.": "コンパニオンのアバターを読み込めませんでした。",
  "The avatar is busy (walking, dancing or in VR). Try again in a moment.":
    "アバターが使用中です（歩行・ダンス・VR）。少し待ってからもう一度お試しください。",
  "Could not photograph the avatar.": "アバターを撮影できませんでした。",
  "End the call first: your companion can't pose for the manga mid-call.":
    "先に通話を終了してください。通話中は漫画のポーズを取れません。",
  "This companion has no avatar to pose.": "このコンパニオンにはポーズを取るアバターがありません。",
  // Games over the Neuro API (GameIntegrationsView / CompanionsView)
  "Games (Neuro API)": "ゲーム（Neuro API）",
  "Rexclaw speaks the Neuro API, the open protocol behind Neuro-sama's game integrations. Games and mods built on it (Slay the Spire 2, Inscryption, Buckshot Roulette, Hollow Knight and many made by the community) connect here, and companions with \"Games\" switched on (Companions tab) play them: the game tells them what is happening and what they can do, and they make their moves while talking it through with you.":
    "Rexclaw は Neuro-sama のゲーム連携を支えるオープンなプロトコル、Neuro API に対応しています。これに対応したゲームや MOD（Slay the Spire 2、Inscryption、Buckshot Roulette、Hollow Knight、コミュニティ製の多数の MOD）がここに接続し、「ゲーム」をオンにしたコンパニオン（コンパニオンタブ）がプレイします。ゲームが状況とできることを伝え、コンパニオンはあなたと話しながら手を打ちます。",
  "Setup: point the game at this address. Most read it from the NEURO_SDK_WS_URL environment variable, some have a setting of their own. Mods that expect Neuro's default address work untouched once the port below is on.":
    "設定：ゲームにこのアドレスを指定します。多くは環境変数 NEURO_SDK_WS_URL から読み取り、独自の設定項目を持つものもあります。Neuro の既定アドレスを前提とする MOD は、下のポートをオンにすればそのまま動きます。",
  "Best for games played one decision at a time: card games, deck-builders, board games, turn-based roguelikes and visual novels. Fast action games don't work, since every move is a full turn of the model. Each integration is a mod you install into the game; find them at ":
    "一手ずつ進むゲームに向いています：カードゲーム、デッキ構築、ボードゲーム、ターン制ローグライク、ノベルゲーム。1 手ごとにモデルの 1 ターンかかるため、速いアクションゲームには向きません。各連携はゲームに入れる MOD で、入手先は ",
  "the Neuro SDK page": "Neuro SDK のページ",
  "Copy": "コピー",
  "Neuro's default address": "Neuro の既定アドレス",
  "Also listen on ws://localhost:%s (this computer only)": "ws://localhost:%s でも待ち受ける（このパソコンのみ）",
  "Not listening: %s": "待ち受けていません：%s",
  "Who plays a game that doesn't choose for itself, like a Neuro mod. The mini-games ask in their library.":
    "Neuro MOD のように相手を選ばないゲームを誰がプレイするか。ミニゲームは一覧で選びます。",
  "Mods play with": "MOD の相手",
  "%s (first with Games on)": "%s（ゲームがオンの最初のコンパニオン）",
  "Nobody has Games on": "ゲームがオンのコンパニオンなし",
  "What a mod does while you aren't on a call with its companion. Off a call, every move and every reply is one text turn on the companion's brain, billed like a chat message.":
    "相手のコンパニオンと通話していないときの MOD の動作。通話外では、1 手・1 返信ごとにコンパニオンの頭脳で 1 ターン使い、チャットのメッセージと同様に課金されます。",
  "Mods, off a call": "MOD（通話外）",
  "Wait for a call": "通話を待つ",
  "Play in a game chat of its own": "ゲーム専用のチャットでプレイ",
  "Play in our latest conversation (remembered)": "最新の会話でプレイ（記憶される）",
  "waiting for a call": "通話待ち",
  "in a game chat": "ゲーム専用チャット",
  "in your latest conversation": "最新の会話",
  "on a call": "通話中",
  "No companion has \"Games\" switched on yet: turn it on in the Companions tab, under Tools.":
    "「ゲーム」をオンにしたコンパニオンがまだいません。コンパニオンタブのツールでオンにしてください。",
  "Connected games": "接続中のゲーム",
  "Mini-games": "ミニゲーム",
  "The Rexmaw games deck: Broadside! (a 3D cannon duel), chess, heads-up Hold'em, Connect Four, Liar's Dice, Blackjack, Crazy Eights, Walk the Plank, Rock Paper Scissors and Tic-Tac-Toe, each with its own modes, music, sound effects, backdrops, doubloons and streaks, and the crew chiming in. In the library you pick who you play with and what happens off a call, see the crew's standings, and record each companion's reaction lines in their own voice. Every game has a chat box and a speech bubble for talking while you play.":
    "レックスモー号のゲームデッキ：ブロードサイド！（3D の海戦）、チェス、ヘッズアップのホールデム、四目並べ、ライアーズダイス、ブラックジャック、クレイジーエイト、板歩き（ハングマン）、じゃんけん、三目並べ。どれもモード、音楽、効果音、背景、ダブロン金貨、連勝記録付きで、クルーも茶々を入れます。一覧で対戦相手と通話外の動作を選び、クルーの順位を見て、コンパニオンのリアクションを本人の声で録音できます。各ゲームにはプレイ中に話せるチャット欄と吹き出しがあります。",
  "Open the mini-games library": "ミニゲーム一覧を開く",
  "Add your own games": "自作ゲームを追加する",
  "Every game is a folder with a game.json (title, description, tags, cover) beside its pages and assets, so a game can be as big as you like: scripts, sounds, three.js scenes. To add your own outside the app (in a private folder), make it an extension: a folder with plugin.json and __init__.py, placed in data/plugins/ or listed under Settings → Extensions, whose static folder holds the game folders.":
    "各ゲームは、ページや素材と並んで game.json（タイトル・説明・タグ・カバー）を置いたフォルダです。スクリプト、サウンド、three.js のシーンなど、いくらでも大きなゲームにできます。自作のゲームをアプリの外（非公開フォルダ）に追加するには拡張機能にします。plugin.json と __init__.py を含むフォルダを data/plugins/ に置くか 設定 → 拡張機能 に登録し、その静的フォルダにゲームのフォルダを入れます。",
  "A page loads /games/lib/neuro.js, juice.js and lines.js (and games.css for the same look), then calls RexGame.create() with the game's name, rules and actions. Copy any built-in game as a starting point; web/public/games/README.md has the details, three.js included. The games then appear in the library under the extension's name. Keep games for grown-ups in a private extension like this, out of the app's own folder.":
    "ページは /games/lib/neuro.js、juice.js、lines.js（同じ見た目にするなら games.css も）を読み込み、ゲーム名・ルール・アクションを渡して RexGame.create() を呼びます。内蔵ゲームをひな形にコピーしてください。詳細（three.js を含む）は web/public/games/README.md にあります。ゲームは拡張機能の名前の下に一覧表示されます。大人向けのゲームは、このように非公開の拡張機能に入れ、アプリのフォルダには置かないでください。",
  "No game connected. Open a mini-game, or start a game with a Neuro API mod.":
    "接続中のゲームはありません。ミニゲームを開くか、Neuro API 対応 MOD 入りのゲームを起動してください。",
  "Neuro API · %s": "Neuro API · %s",
  "player: %s": "プレイヤー：%s",
  "Waiting on a move": "手番待ち",
  "No actions registered": "登録されたアクションはありません",
  "Games (Neuro API — see the Games tab)": "ゲーム（Neuro API — ゲームタブを参照）",
  // ── Toy box (components/ToyTray.jsx, models/toys/) ──────────────────────
  "Toy box: treats, toys and gadgets to play with": "おもちゃ箱：おやつ・おもちゃ・ガジェットで遊ぼう",
  "Close the toy box": "おもちゃ箱を閉じる",
  "Treats": "おやつ",
  "Toys": "おもちゃ",
  "Gadgets": "ガジェット",
  "Lights": "ライト",
  "Crew": "クルー",
  "Drag it out to put it down, or click to toss it over": "ドラッグして置くか、クリックで投げ渡す",
  "Click a gadget to switch it on; scroll over it to turn it, Shift + scroll to raise or lower the fan.":
    "ガジェットはクリックでオン、スクロールで向きを変え、Shift + スクロールで扇風機の高さを変えます。",
  "Click a light to switch it on; scroll over it to change its shade.":
    "ライトはクリックでオン、スクロールでシェードの色を変えます。",
  "Hold a treat up to their mouth to feed them, or click to toss it over.":
    "おやつを口元に持っていくと食べさせられます。クリックで投げ渡すこともできます。",
  "Grab a ball and throw it, or leave it lying about for them.":
    "ボールをつかんで投げるか、置いておくと自分で遊びます。",
  "Hand them something from the ship and see what they make of it.":
    "船の品を渡して、どうするか見てみましょう。",
  "Pets": "ペット",
  "Mounts": "乗りもの",
  "Set a pet down and it makes itself at home. Click it to hear it; hold it against their chest and they'll take it in their arms.":
    "ペットを置くと、自由に過ごします。クリックで鳴き、胸元に持っていくと抱っこしてくれます。",
  "Pick an animal and they climb on; it carries them wherever they walk. Put it away (right-click it) to get them down.":
    "動物を選ぶと背中に乗り、歩くときは動物が運んでくれます。片付ける（右クリック）と降ります。",
  "Evie": "エヴィ",
  "Scupper": "スカッパー",
  "Basil": "バジル",
  "Pip": "ピップ",
  "Biscuit": "ビスケット",
  "Encore": "アンコール",
  "Gerald": "ジェラルド",
  "Barnacle": "バーナクル",
  "clack!": "カチカチ！",
  "Tennis ball": "テニスボール",
  "Horse": "ウマ",
  "Bull": "ウシ",
  "Camel": "ラクダ",
  "Elephant": "ゾウ",
  "meow!": "ニャー！",
  "woof!": "ワン！",
  "thump!": "トン！",
  "ribbit!": "ケロッ！",
  "SQUAWK!": "ギャー！",
  "hoo, hoo!": "ホー、ホー！",
  "CHOMP!": "ガブッ！",
  "hello, %s!": "こんにちは、%s！",
  "there you go, %s": "よしよし、%s",
  "aww, %s": "かわいいね、%s",
  "I've got you, %s": "だいじょうぶだよ、%s",
  "there you are, %s": "おいで、%s",
  "%s! that was mine!": "%s！それ、わたしのだったのに！",
  "good dog, %s!": "えらいね、%s！",
  "fetch!": "とってこい！",
  "go on, %s!": "それ、%s！",
  "Put all the toys away (right-click one, or drop it back here, to put just that one away)":
    "おもちゃを全部片付ける（ひとつだけなら、右クリックするか、ここに戻します）",
  "Keep playing with toys: on. They also go for toys lying about on their own. Click to have them only react to what you do.":
    "おもちゃで遊び続ける：オン。置いてあるおもちゃにも自分から遊びに行きます。クリックすると、あなたの操作にだけ反応します。",
  "Keep playing with toys: off. They only react to what you do. Click to let them play on their own too.":
    "おもちゃで遊び続ける：オフ。あなたの操作にだけ反応します。クリックすると、自分からも遊ぶようになります。",
  "Mute toy sounds": "おもちゃの音を消す",
  "Toy sounds on": "おもちゃの音を出す",
  "Put all the toys away": "おもちゃを全部片付ける",
  // Mascot settings window → Toys (components/MascotToysTab.jsx)
  "Toy box": "おもちゃ箱",
  "Click one to toss it over. On the avatar: grab toys to throw them, click bubbles to pop them, click a gadget or light to switch it on and scroll over it to turn it or change its shade (Shift + scroll raises or lowers the fan). Right-click a toy to put it away.":
    "クリックで投げ渡します。アバター側では、おもちゃはつかんで投げられ、シャボン玉はクリックで割れます。ガジェットやライトはクリックでオン、スクロールで向きやシェードの色を変えます（Shift + スクロールで扇風機の高さ）。右クリックで片付けます。",
  "Keep playing with toys": "おもちゃで遊び続ける",
  "They also go for toys lying about on their own. Off, they only react to what you do.":
    "置いてあるおもちゃにも自分から遊びに行きます。オフにすると、あなたの操作にだけ反応します。",
  "Toy sounds": "おもちゃの音",
  "Donut": "ドーナツ",
  "Strawberry": "いちご",
  "Grape": "ぶどう",
  "Hot pepper": "激辛とうがらし",
  "Apple": "りんご",
  "Banana": "バナナ",
  "Ice cream": "アイスクリーム",
  "Cupcake": "カップケーキ",
  "Noodles": "ラーメン",
  "Tea": "紅茶",
  "Coffee": "コーヒー",
  "Water bottle": "ペットボトルの水",
  "Basketball": "バスケットボール",
  "Football": "サッカーボール",
  "Rugby ball": "ラグビーボール",
  "Bubble wand": "シャボン玉",
  "Fan": "扇風機",
  "Hair dryer": "ドライヤー",
  "Smoke machine": "スモークマシン",
  "Disco ball": "ミラーボール",
  "Ceiling light": "天井の照明",
  "Sun": "太陽",
  "Desk lamp": "デスクライト",
  "Floor lamp": "フロアランプ",
  "Paper lantern": "ちょうちん",
  "Candles": "キャンドル",
  "Moon lamp": "月のランプ",
  "Neon sign": "ネオンサイン",
  "Campfire": "たき火",
  "Galaxy projector": "星空プロジェクター",
  "Aquarium": "水槽",
  "Jack-o'-lantern": "ジャック・オー・ランタン",
  "Gerald plush": "ジェラルドのぬいぐるみ",
  "Treasure chest": "宝箱",
  "Message in a bottle": "ボトルメール",
  "Ship's biscuit": "船乗りのビスケット",
  // The Christmas tab, and what they say while playing with it.
  "Christmas": "クリスマス",
  "Christmas tree": "クリスマスツリー",
  "Snow globe": "スノードーム",
  "Mystery present": "ひみつのプレゼント",
  "Christmas cracker": "クリスマスクラッカー",
  "Gingerbread person": "ジンジャーブレッド",
  "Candy cane": "キャンディケイン",
  "Mince pie": "ミンスパイ",
  "Hot chocolate": "ホットチョコレート",
  "Click the tree to light it, shake the snow globe to make it snow, hold a cracker out to them to pull it, and click a present to open it.":
    "ツリーはクリックで点灯、スノードームは振ると雪が降ります。クラッカーは差し出して一緒に引っぱり、プレゼントはクリックで開けましょう。",
  "that's the last one!": "これで最後！",
  "all done!": "完成！",
  "perfect spot": "ここがぴったり",
  "today's bauble!": "今日のオーナメント！",
  "so pretty…": "きれい…",
  "it smells like Christmas": "クリスマスの匂いがする",
  "look at it glow": "きらきらしてる",
  "got one!": "つかまえた！",
  "cold!": "つめたっ！",
  "snow day!": "雪だ雪だ！",
  "it's snowing!!": "雪が降ってる！！",
  "wait, in here?!": "え、ここで？！",
  "it works!!": "ほんとに降った！！",
  "oh!! look!": "わあ！！見て！",
  "no way!!": "うそでしょ！！",
  "I love it!!": "すっごくうれしい！！",
  "just what I wanted!": "これが欲しかったの！",
  "is it… a boat?": "これは…船？",
  "I think it moved": "今、動いた気がする",
  "just a tiny peek…?": "ちょっとだけ見ちゃ…だめ？",
  "socks. it's socks.": "靴下。これは靴下だね。",
  "grab the other end!": "そっちの端を持って！",
  "pull it with me!": "一緒に引っぱって！",
  "ready… pull!": "せーの…引っぱれ！",
  "three, two, one…": "さん、に、いち…",
  "fine, I'll pull both ends": "いいよ、両方ひとりで引くから",
  "BANG!": "パーンッ！",
  "we did it!": "やったね！",
  "I get the crown!": "王冠もらった！",
  "I win!": "わたしの勝ち！",
  "can't catch me!": "つかまらないよ！",
  "HEY!!": "ちょっと！！",
  "come back here!": "待てー！",
  "*puff* *puff*": "ゼェ…ゼェ…",
  "okay, you win": "うん、きみの勝ち",
  "…it's faster than me": "…足、はやすぎ",
  "gotcha!": "つかまえた！",
  "How does a kraken win at crackers?": "クラーケンがクラッカーに強いのはなぜ？",
  "It pulls four at once.": "一度に四本引けるから。",
  "Why did the snowman leave the party early?": "雪だるまがパーティーを早く抜けたのはなぜ？",
  "He was starting to feel like a puddle.": "水たまりになりそうだったから。",
  "What do you call a reindeer who won't ask for directions?": "道を聞きたがらないトナカイはどうなる？",
  "Lost. Eight times.": "迷子。八回も。",
  "What's a seagull's favourite carol?": "カモメの好きなクリスマスソングは？",
  "Any with chips in the chorus.": "サビにポテトが出てくるやつ。",
  "What happens if you shake a snow globe on a Monday?": "月曜日にスノードームを振るとどうなる？",
  "Same Monday, but pretty.": "月曜日のまま。でも、きれい。",
  // What the companion says while playing.
  "CLANK": "ガキンッ",
  "CLONK": "ゴツン",
  "blegh, a bad one!": "うぇっ、ハズレだ！",
  "ew, it's gone off": "うっ、いたんでる",
  "blegh!": "うぇっ！",
  "ugh, that's not right…": "うっ、なんか変…",
  "perfect tea~": "完璧な一杯〜",
  "just how I like it": "ちょうどいい感じ",
  "ahh~": "はぁ〜",
  "so warm…": "あったまる…",
  "ahh, refreshing": "ぷはーっ、生き返る",
  "needed that": "これが欲しかった",
  "just what I needed": "ちょうど欲しかったの",
  "BZZT": "ビビビッ",
  "I can hear colours!": "色が聞こえる！",
  "let's GO!": "いくぞーっ！",
  "wide awake!!": "目がギンギン！！",
  "so good!!": "おいしすぎる！！",
  "my favourite!": "大好物！",
  "mmm!!": "んん〜！！",
  "thanks!": "ありがと！",
  "tasty": "うまっ",
  "HOT HOT HOT": "からっ！からっ！からっ！",
  "…water": "…み、みず",
  "swish!": "スパッ！",
  "nothing but net!": "ノータッチ！",
  "YES!": "よしっ！",
  "aww": "あぁ〜",
  "so close!": "おしい！",
  "one more": "もう一回",
  "argh!": "くっ！",
  "off the bar!": "バーに当たった！",
  "nice throw!": "ナイス！",
  "nice shot!": "ナイスシュート！",
  "woah!": "おおっ！",
  "you're good!": "うまいね！",
  "Gerald!!": "ジェラルド！！",
  "so squishy": "ふわふわ〜",
  "chomp chomp": "がぶがぶ",
  "hey!": "ちょっと！",
  "GOAL!": "ゴール！",
  "GOAL!!": "ゴール！！",
  "top corner!": "隅に決まった！",
  "yes yes yes!": "やったやった！",
  "argh, the post!": "うわ、ポスト！",
  "aaaaaaaa~": "あ゛ー゛ー゛ー゛ー゛",
  "we come in peace~": "ワレワレハ ウチュウジンダ〜",
  "ahhhh": "はぁ〜〜",
  "so fluffy now": "ふわっふわ",
  "ahh, warm": "あったか〜い",
  "thank you~": "ありがと〜",
  "*cough*": "けほっ",
  "so foggy…": "まっしろ…",
  "party!!": "パーティー！！",
  "let's dance!": "踊ろう！",
  "treasure!!": "お宝だ！！",
  "doubloons!": "金貨だ！",
  "we're rich!": "大金持ち！",
  "%s doubloons!": "金貨%s枚！",
  "POP": "ポンッ",
  "it's a map!": "地図だ！",
  "\"X marks the spot…\"": "「宝は×印の下に…」",
  "\"help, I'm stuck in a bottle factory\"": "「たすけて、ビン工場に閉じこめられた」",
  "\"ahoy from the Rexmaw!\"": "「レックスモー号よりアホーイ！」",
  "hey!!": "こらっ！！",
  "eep!": "ひゃっ！",
  "heh": "へへっ",
  "BRAIN FREEZE": "キーン！",
  "brain freeze!!": "頭キーンってする！！",
  "ow ow, cold!": "いたた、つめたっ！",
  "…worth it": "…でもおいしい",
  "NOM!": "パクッ！",
  "aww!": "あ〜っ！",
  "missed!": "はずした！",
  "so close": "おしい",
  "OVER!": "成功！",
  "right between the posts!": "ど真ん中！",
  "conversion!": "コンバージョン成功！",
  "yes!!": "よっしゃ！！",
  "wide…": "外れた…",
  "pulled it!": "引っかけた！",
  "off the post!": "ポストに当たった！",
  "ugh, the woodwork": "うぅ、ポスト…",
  "under the bar…": "バーの下…",
  "not enough on it": "飛距離が足りない",
  "lights on!": "電気ついた！",
  "ah, I can see": "あ、見える",
  "sunshine~": "お日さま〜",
  "ooh, warm sun": "わぁ、ぽかぽか日なた",
  "that's us!": "うちらのだ！",
  "ooh, neon!": "わぁ、ネオン！",
  "candlelight~": "キャンドルの灯り〜",
  "so cosy…": "落ち着く…",
  "a little moon!": "小さなお月さま！",
  "so pretty": "きれい",
  "cosy~": "いい感じ〜",
  "ooh, nice light": "わぁ、いい明かり",
  "so warm": "あったかい光",
  "ahh, toasty": "はぁ、ぽかぽか",
  "I love a campfire": "たき火っていいよね",
  "hello in there…": "中に誰かいる…？",
  "what a face": "すごい顔",
  "is someone home?": "おじゃましまーす？",
  "EEK!": "きゃっ！",
  "AAH!!": "わぁぁ！！",
  "it moved!!": "動いた！！",
  "okay, that got me": "もう、びっくりした",
  "my heart…": "心臓が…",
  "happy Halloween, I guess!": "ハッピーハロウィン…かな！",
  "woah…": "わぁ…",
  "so many stars…": "星がいっぱい…",
  "it's beautiful": "きれい…",
  "a shooting star!": "流れ星！",
  "quick, make a wish!": "早く、お願いごと！",
  "dinner time!": "ごはんだよ！",
  "here you go, fishies": "はい、お魚さんたち",
  "look at them go": "すいすい泳いでる",
  "so peaceful…": "癒やされる…",
  "hi, little fish!": "やあ、お魚さん！",
  // Neural body motion (NeuralMotionSection, Mascot settings → Body motion, avatar editor)
  "Neural body motion": "ニューラルボディモーション",
  "Body motion": "ボディモーション",
  "Use in calls (replaces clip gestures)": "通話で使う（クリップのジェスチャーの代わり）",
  "Torso": "胴体",
  "Head": "頭",
  "Arms": "腕",
  "Fingers": "指",
  "Hips + legs": "腰と脚",
  "Foot IK": "足の IK",
  "Shuffling": "足踏み",
  "no weights": "重みなし",
  "Weights go in %s": "重みファイルの置き場所：%s",
  "Test with a speech file": "音声ファイルでテスト",
  "Play a sample": "サンプルを再生",
  "No default": "既定なし",
  "not installed": "未インストール",
  "Taken when switching to a companion with this avatar; the voice view's Neural body motion controls can change it after.":
    "このアバターのコンパニオンに切り替えたときに適用されます。その後はボイス画面のニューラルボディモーション設定で変更できます。",
  "Lets the companion play games that connect to Rexclaw over the Neuro API — mods and games made for Neuro-sama, or the mini-games in the Games tab. The game tells the companion what is happening and what it can do, and the companion makes its moves (game_action, game_status). On calls the tools are there from the start, so a game can connect mid-call; in text chats only while a game is connected.":
    "Neuro API で Rexclaw に接続するゲーム（Neuro-sama 向けの MOD やゲーム、ゲームタブのミニゲーム）をコンパニオンがプレイできるようにします。ゲームが状況とできることを伝え、コンパニオンが手を打ちます（game_action、game_status）。通話では最初からツールがあるので通話中にゲームを接続でき、テキストチャットではゲームの接続中のみ使えます。",

  // ── 2D PNG looks, create_outfit / create_character ─────────────────────
  // Avatar editor: a look's model and its generation
  "A 3D VRM model, a rigged 2D character (Iki) that turns, emotes and moves its hair, or a 2D image that blinks and talks with optional extra frames":
    "3D の VRM モデル、向きや表情が変わり髪が揺れるリグ付き 2D キャラクター（Iki）、またはまばたきして話す 2D 画像（追加フレームは任意）",
  "2D rig (Iki)":
    "2D リグ（Iki）",
  "Lip sync":
    "リップシンク",
  "Voice matching":
    "声の照合",
  "Classic":
    "クラシック",
  "Which sounds their mouth shapes. Voice matching compares the voice with recorded vowels and picks the right one far more often; Classic goes by the loudest pitches. Voice matching needs this app opened on this computer or over https, and falls back to Classic otherwise.":
    "口がどの音の形になるかの決め方です。「声の照合」は録音された母音と声を比べ、正しい母音をずっと高い割合で選びます。「クラシック」は強い音の高さから推定します。「声の照合」はこのパソコンで開いたとき、または https のときに使え、それ以外ではクラシックになります。",
  "MIT, Noeri Huisman, after hecomi's uLipSync. Hears which vowel is spoken, for the lip sync. The voice profile comes from AIRI (MIT).":
    "MIT、Noeri Huisman（hecomi の uLipSync を移植）。リップシンクのために話された母音を聞き分けます。音声プロファイルは AIRI（MIT）のものです。",
  "Show":
    "表示",
  "Whole figure":
    "全身",
  "Waist up":
    "腰から上",
  "How much of a full-length drawing is on screen. Waist up leaves the legs out, so the full-body view and gestures don't zoom out as far.":
    "全身が描かれたキャラクターをどこまで表示するかです。「腰から上」では脚を表示しないので、全身表示やジェスチャーのときにカメラがあまり引きません。",
  "Idle movement":
    "待機中の動き",
  "Calm":
    "落ち着いた",
  "Poised":
    "おしとやか",
  "Lively":
    "いきいき",
  "Its own idle animation":
    "専用の待機アニメーション",
  "Same as 3D models":
    "3D モデルと同じ",
  "How the character moves while it only stands and talks. Calm sways and looks around, the body following the head; Lively hardly keeps still, more so while talking; Poised moves little and slowly; the 3D one is the movement VRM models get, body motion model included.":
    "立って話しているだけのときの動き方です。「落ち着いた」はゆっくり揺れて周りを見回し、体が頭についていきます。「いきいき」はほとんどじっとせず、話しているあいだはさらによく動きます。「おしとやか」は小さくゆっくり動きます。「3D モデルと同じ」は VRM モデルと同じ動き（ボディモーションモデルを含む）です。",
  "Iki model":
    "Iki モデル",
  "Head turns":
    "頭の動き",
  "How far the drawn head turns, nods and tilts with the companion's movement. Lower it if the face stretches or a gap opens at the hair.":
    "コンパニオンの動きに合わせて、絵の頭がどれだけ向きを変え、うなずき、傾くか。顔が伸びたり髪に隙間ができたりするときは下げてください。",
  "Body sway":
    "体の揺れ",
  "How far the drawn body and arms lean and sway with the companion's movement.":
    "コンパニオンの動きに合わせて、絵の体と腕がどれだけ傾き、揺れるか。",
  "What each emotion the companion sets for itself shows on this rig.":
    "コンパニオンが自分で選ぶ感情ごとに、このリグが見せる表情です。",
  "Expression for each emotion":
    "感情ごとの表情",
  "The rig's own":
    "リグ独自の表情とモーション",
  "Drawn into the rig by its author. The companion can play the motions as gestures.":
    "リグの作者が用意したものです。モーションはコンパニオンがジェスチャーとして使えます。",
  "The rig's own brows, eyes and mouth.":
    "リグ自身の眉・目・口。",
  "How strongly each part of the face moves on this rig. 1 is the strength it was drawn for. Play a part, a feeling or a gesture to see it; the sliders it uses light up.":
    "このリグで顔の各パーツがどれだけ強く動くか。1 が作られたときの強さです。パーツや感情、ジェスチャーを再生すると確認でき、使われるスライダーが光ります。",
  "MIT, Zeikar. Plays the rigged 2D avatars (.iki).":
    "MIT、Zeikar。リグ付き 2D アバター（.iki）の再生。",
  "3D model (VRM)": "3D モデル（VRM）",
  "2D image (PNG)": "2D 画像（PNG）",
  "VRM": "VRM",
  "Image (eyes open, mouth closed)": "画像（目を開け、口を閉じた状態）",
  "Mouth open": "口を開けた状態",
  "Eyes closed": "目を閉じた状態",
  "Mouth open + eyes closed": "口を開け + 目を閉じた状態",
  "Main look": "メインの見た目",
  "Main look (required)": "メインの見た目（必須）",
  "Generate…": "生成…",
  "Make the image and its talking and blinking frames on the provider picked for images: Grok Imagine, Venice AI or your ComfyUI (Settings → Image and video generation)":
    "画像と、話す・まばたきするフレームを、画像用に選んだプロバイダーで作ります：Grok Imagine、Venice AI、またはあなたの ComfyUI（設定 → 画像・動画の生成）",
  "Likeness from": "見た目の参照元",
  "Upload a picture…": "画像をアップロード…",
  "Nothing — describe them below": "なし — 下で説明する",
  "Character": "キャラクター",
  "Who they are and what they look like": "どんな人物で、どんな見た目か",
  "Empty keeps the outfit in the picture": "空欄なら画像の衣装のまま",
  "What they wear": "着ているもの",
  "Four images — this takes a minute or so.": "画像 4 枚 — 1 分ほどかかります。",
  "Generation failed": "生成に失敗しました",

  // Companions list and editor
  "Could not load the starter prompt": "初期プロンプトを読み込めませんでした",
  "Auto-generated: characters companions created in a roleplay (create_character) and viewers generated for a simulated chat":
    "自動生成：ロールプレイ中にコンパニオンが作ったキャラクター（create_character）と、模擬チャット用に生成した視聴者",
  "Hide auto-generated": "自動生成を隠す",
  "Only auto-generated": "自動生成のみ",
  "auto-generated": "自動生成",
  "Auto-generated character": "自動生成キャラクター",
  "Made up by a companion during a roleplay (create_character). Untick to keep them as one of your own companions; the list's filter goes by this mark.":
    "ロールプレイ中にコンパニオンが作ったキャラクターです（create_character）。チェックを外すと自分のコンパニオンとして残せます。一覧のフィルターはこの印で絞り込みます。",
  "Settings…": "設定…",
  "What the characters run on (voice setup, text chat brain) and the voices the companion picks from":
    "キャラクターが使うもの（音声セットアップ、テキストチャットの頭脳）と、コンパニオンが選べる声",
  "Create 2D PNG outfits (create_outfit)": "2D PNG の衣装を作る（create_outfit）",
  "Lets the companion design a new outfit during a voice call and change into it (create_outfit): a 2D picture of them wearing it is drawn from how they look now (four images, about a minute on Grok Imagine; on your ComfyUI when create_image uses it, which needs its image-edit workflow) and added to their avatar's outfits. On a 3D (VRM) avatar they become a drawn 2D picture in the new outfit, and change_outfit switches them back. Only for avatars you made or copied in the app (bundled ones are read-only), and the full-body portrait makes the best likeness.":
    "ボイス通話中にコンパニオンが新しい衣装をデザインして着替えられるようにします（create_outfit）。今の見た目から、その衣装を着た 2D の絵が描かれ（画像 4 枚、Grok Imagine で約 1 分。create_image が ComfyUI を使う設定ならあなたの ComfyUI で、画像編集ワークフローが必要）、アバターの衣装に追加されます。3D（VRM）アバターでは新しい衣装の間は 2D の絵になり、change_outfit で元に戻ります。アプリで作成またはコピーしたアバターのみ対象です（同梱のアバターは読み取り専用）。全身ポートレートがあると一番似せられます。",
  "Create 2D PNG characters (create_character)": "2D PNG のキャラクターを作る（create_character）",
  "Lets the companion make up a new character for a roleplay during a voice call and bring them in (create_character): a 2D picture of them is drawn (on Grok Imagine, or on your ComfyUI when create_image uses it, which needs its text-to-image and image-edit workflows), they get a voice from the list in Settings… beside this switch (Grok's voices by default) and the personality the companion writes, and they join the call speaking for themselves. Settings… also picks the voice setup and text chat brain they run on. Takes four images (about a minute on Imagine); each character in the call is another voice connection. They are saved as auto-generated companions with memory, the call-companion tools (so they can leave the call when their part is done), speaks-first and time-aware resume on and no other tools, which you can keep, edit or delete.":
    "ボイス通話中にコンパニオンがロールプレイ用の新しいキャラクターを考えて呼び込めるようにします（create_character）。キャラクターの 2D の絵が描かれ（Grok Imagine、または create_image が ComfyUI を使う設定ならあなたの ComfyUI で、テキストから画像と画像編集のワークフローが必要）、このスイッチ横の「設定…」のリストから声（既定は Grok の声）、コンパニオンが書いた人物像を受け取り、自分の言葉で話す参加者として通話に加わります。「設定…」では使う音声セットアップとテキストチャットの頭脳も選べます。画像 4 枚（Imagine で約 1 分）かかり、通話中のキャラクターごとに音声接続が 1 つ増えます。メモリ、コンパニオン呼び出しツール（出番が終わったら自分で通話を抜けられるように）、最初に話す、時刻を意識した再開がオンで、ほかのツールはオフの自動生成コンパニオンとして保存され、残すことも編集・削除することもできます。",
  "Follows create_image's engine (Settings → Image and video generation): Grok Imagine with your xAI API key, Venice AI's image edit model, or your ComfyUI's image-edit workflow.":
    "create_image のエンジン（設定 → 画像・動画の生成）に従います：xAI API キーで Grok Imagine、Venice AI の画像編集モデル、またはあなたの ComfyUI の画像編集ワークフロー。",
  "Follows create_image's engine (Settings → Image and video generation): Grok Imagine with your xAI API key, Venice AI's image and image edit models, or your ComfyUI's text-to-image and image-edit workflows.":
    "create_image のエンジン（設定 → 画像・動画の生成）に従います：xAI API キーで Grok Imagine、Venice AI の画像モデルと画像編集モデル、またはあなたの ComfyUI のテキストから画像・画像編集ワークフロー。",

  // Characters dialog (create_character settings)
  "Characters": "キャラクター",
  "The characters this companion creates in a roleplay join the call as companions of their own. Choose what they run on and which voices the companion can give them.":
    "このコンパニオンがロールプレイで作るキャラクターは、独立したコンパニオンとして通話に加わります。何で動かすか、コンパニオンがどの声を割り当てられるかを選びます。",
  "Same as this companion (%s)": "このコンパニオンと同じ（%s）",
  "Same as this companion": "このコンパニオンと同じ",
  "Voices (Grok voice names or custom xAI voice ids)": "声（Grok の声の名前、または xAI のカスタムボイス ID）",
  "Voices (%s)": "声（%s）",
  "Using Grok's %s voices with xAI's descriptions.": "Grok の %s 種類の声を xAI の説明付きで使用中です。",
  "No list: characters get the voice setup's default voice.": "リストなし：キャラクターには音声セットアップの既定の声が使われます。",
  "Customise the list": "リストをカスタマイズ",
  "Add voices": "声を追加",
  "Add voice": "声を追加",
  "What it sounds like, e.g. deep older male, British accent": "どんな声か（例：低い声の年配男性、イギリス英語のアクセント）",
  "Back to Grok's voices as shipped": "同梱の Grok の声に戻す",
  "Back to the setup's default voice": "セットアップの既定の声に戻す",
  "Use Grok's list": "Grok のリストを使う",
  "Clear the list": "リストを消去",
  // Simulated chats (Settings → Live chat) and their idle event
  "Read simulated stream chat": "模擬配信チャットを読む",
  "Simulated chat": "模擬チャット",
  "Simulated chats": "模擬チャット",
  "Simulated chat: %s": "模擬チャット：%s",
  "no simulated chat": "模擬チャット未選択",
  "Choose a simulated chat…": "模擬チャットを選択…",
  "None yet — add one in Settings → Live chat": "まだありません — 設定 → ライブチャット で追加してください",
  "The simulated chat this event reads. It writes only during a call whose companion has such an event, and stops a minute after the call ends. Set them up in Settings → Live chat.":
    "このイベントが読む模擬チャットです。そのようなイベントを持つコンパニオンとの通話中だけ書き込まれ、通話終了の 1 分後に止まります。設定 → ライブチャット で用意します。",
  "The open idle event has no simulated chat picked — finish it or cancel it, then save again.":
    "開いているアイドルイベントに模擬チャットが選ばれていません — 仕上げるかキャンセルしてから、もう一度保存してください。",
  "Try a stream out in private: companions play the viewers and write the chat while you're on a call, following what is said. Give a companion an idle event of the type 'Read simulated stream chat' and pick one of these. A chat writes only during such a call.":
    "配信を非公開で試せます：通話中、コンパニオンたちが視聴者役として話の流れを追いながらチャットを書き込みます。コンパニオンに「模擬配信チャットを読む」タイプのアイドルイベントを設定し、ここのチャットを選んでください。チャットはそのような通話の間だけ書き込まれます。",
  "Viewers' brain": "視聴者のブレイン",
  "Each viewer's own": "各視聴者のもの",
  "What the viewers write their messages on. Their own: each on the brain their own text chat uses. A setup: all of them on that setup's text chat brain, without changing the companions themselves. A viewer needs about as long as a message takes to write before a reaction shows, so a quick model (one that answers in about a second, without long reasoning) keeps the chat in step with what is being said.":
    "視聴者がメッセージを書くブレインです。各視聴者のもの：それぞれ自分のテキストチャットと同じブレインで書きます。セットアップ：全員がそのセットアップのテキストチャット用ブレインで書きます（コンパニオン自体の設定は変わりません）。反応が表示されるまでにはメッセージを書く時間がかかるため、速いモデル（長い推論なしで 1 秒ほどで返すもの）を使うと、チャットが話の流れについていけます。",
  "Add simulated chat": "模擬チャットを追加",
  "Save simulated chat": "模擬チャットを保存",
  "No simulated chats yet.": "模擬チャットはまだありません。",
  "Could not load the simulated chats": "模擬チャットを読み込めませんでした",
  "Could not save the simulated chat": "模擬チャットを保存できませんでした",
  "Could not generate viewers": "視聴者を生成できませんでした",
  "Delete the simulated chat '%s'? Its viewers stay on the Companions tab.":
    "模擬チャット「%s」を削除しますか？視聴者はコンパニオンタブに残ります。",
  "(deleted companion)": "（削除されたコンパニオン）",
  "e.g. Friday test stream": "例：金曜のテスト配信",
  "Pace": "ペース",
  "Quiet": "静か",
  "Steady": "ふつう",
  "Busy": "にぎやか",
  "Flood": "洪水",
  "How fast the chat moves on average. Quiet (2 a minute) is about what a real channel with a few dozen viewers gets; from around 40 a minute a chat stops being a conversation. Messages arrive at random, more of them right after something is said and fewer once the call has been silent for five minutes. Every message is one request to the viewer's brain.":
    "チャットが平均してどれくらいの速さで流れるかです。「静か」（毎分 2 件）は視聴者数十人の実際のチャンネルと同じくらいで、毎分 40 件あたりからチャットは会話として成り立たなくなります。メッセージはランダムに届き、誰かが話した直後は増え、通話が 5 分間静かだと減ります。メッセージ 1 件ごとに、その視聴者のブレインへリクエストを 1 回送ります。",
  "Messages a minute": "1 分あたりのメッセージ数",
  "About the stream": "配信について",
  "What the viewers are told about the stream they're watching: who is on, what it's about, what the channel is like. They also see the last things said on the call and the chat so far.":
    "視聴者に伝える配信の説明です：誰が出ているか、何の配信か、どんなチャンネルか。視聴者は通話での直近の発言と、これまでのチャットも見ます。",
  "e.g. 'A late-night just-chatting stream: Eve and a co-host talk about games and whatever chat brings up.'":
    "例：「深夜の雑談配信：Eve と相方がゲームやチャットの話題について話します。」",
  "Viewers": "視聴者",
  "The companions who write this chat. Each writes as themselves, on the brain their own text chat uses. Weight is how much of the chat is theirs compared with the others - in a real chat a few viewers do most of the talking; 0 keeps them in the list without writing.":
    "このチャットを書き込むコンパニオンです。それぞれが自分自身として、自分のテキストチャットと同じブレインで書きます。重みは、ほかの視聴者と比べてチャットのどれだけを占めるかです（実際のチャットでは、少数の視聴者が発言の大半を占めます）。0 にすると一覧に残したまま書き込みません。",
  "Add a companion…": "コンパニオンを追加…",
  "Generate viewers…": "視聴者を生成…",
  "Invent new viewers from a rough description. Each becomes an auto-generated companion with the stand-in robot for a picture, and joins this chat.":
    "大まかな説明から新しい視聴者を作ります。それぞれが、代役ロボットを絵にした自動生成コンパニオンになり、このチャットに加わります。",
  "Name the chat first.": "先にチャットに名前を付けてください。",
  "How many": "人数",
  "Their brain": "ブレイン",
  "The brain the new viewers write their messages on. It also invents them. Each viewer is a companion, so this can be changed per viewer on the Companions tab later.":
    "新しい視聴者がメッセージを書くブレインです。視聴者の考案にも使います。視聴者はそれぞれコンパニオンなので、あとでコンパニオンタブから個別に変更できます。",
  "Who they are, roughly (optional)": "どんな人たちか、大まかに（任意）",
  "e.g. 'A mix of regulars and newcomers: a couple of jokers, someone who asks a lot of questions, a quiet fan who mostly posts emotes.'":
    "例：「常連と新規が半々：冗談好きが数人、質問の多い人、ほぼエモートだけの静かなファン。」",
  "Generating…": "生成中…",
  "Saves this chat, then adds the new viewers to it.": "このチャットを保存してから、新しい視聴者を加えます。",
  "No viewers yet — add companions, or generate some.": "視聴者はまだいません — コンパニオンを追加するか、生成してください。",
  "weight": "重み",
  "Remove from this chat (the companion stays)": "このチャットから外す（コンパニオンは残ります）",
  "Chat window": "チャットウィンドウ",
  "A window that shows the simulated chat as it is written during a call - to watch it yourself, or to capture in your streaming software.":
    "通話中に書き込まれる模擬チャットを表示するウィンドウです。自分で眺めたり、配信ソフトでキャプチャしたりできます。",
  "%s viewers": "視聴者 %s 人",
  "%s messages a minute": "毎分 %s 件",
  "live": "配信中",
  "waiting for a call": "通話待ち",
  "The viewers are just arriving…": "視聴者が集まってきています…",
  "The chat is written during a call with a companion whose idle events read it.":
    "チャットは、アイドルイベントでこのチャットを読むコンパニオンとの通話中に書き込まれます。",

  // You on screen (OnscreenAvatarSection, Settings)
  "You on screen": "画面に出るあなた",
  "Show me as my avatar": "自分をアバターで表示",
  "Your own avatar with your companion, moving with your head and face. An iPad or iPhone running the free VTube Studio app does the tracking.":
    "コンパニオンと一緒に映るあなた自身のアバターです。頭と顔の動きに合わせて動きます。トラッキングには、無料のVTube Studioアプリを入れたiPadかiPhoneを使います。",
  "Pick your avatar first: Settings, then On-screen avatar.": "先にアバターを選んでください：設定の「画面上のアバター」",
  "Following your face": "顔を追跡中",
  "Connected, but it can't see your face": "接続済みですが、顔が見えていません",
  "Type the address VTube Studio shows on the iPad": "iPadのVTube Studioに表示されるアドレスを入力してください",
  "That isn't an address. It looks like 192.168.1.20": "アドレスの形式ではありません。192.168.1.20 のような形です",
  "No answer from the iPad yet. VTube Studio has to be open there, with \"3rd Party PC Clients\" on, on the same network":
    "iPadからまだ応答がありません。同じネットワーク上のiPadでVTube Studioを開き、「3rd Party PC Clients」をオンにしてください",
  "iPad address": "iPadのアドレス",
  "In VTube Studio on the iPad: Settings, first tab, at the bottom. Turn on \"3rd Party PC Clients\", then \"Show IP list\".":
    "iPadのVTube Studioで、設定の最初のタブの一番下にある「3rd Party PC Clients」をオンにし、「Show IP list」を押します。",
  "Where": "位置",
  "On their head": "頭の上",
  "In the scene": "シーンの中",
  "Drag it with Ctrl or Shift held to move it, right-drag to turn it, and scroll meanwhile to resize it. In walk mode, press the number after your companions' (2 with one companion) to walk it.":
    "CtrlかShiftを押しながらドラッグで移動、右ドラッグで向きの変更、その間のスクロールで大きさの変更ができます。歩行モードでは、コンパニオンの次の番号（1人なら2）を押すと歩かせられます。",
  "Automatic follows your mouth on camera, and your microphone in a call while the camera can't see you.":
    "「自動」はカメラに映る口の動きに合わせます。カメラに映っていない間は、通話中のマイクの声に合わせます。",
  "Camera only": "カメラのみ",
  "Microphone only": "マイクのみ",
  "Mirror me": "鏡のように左右反転",
  "Lean to one side and it leans the same way on screen, as in a mirror.": "体を傾けると、鏡のように画面でも同じ側に傾きます。",
  "Recentre": "正面を合わせる",
  "Sit as you usually do, look at the screen with a calm face, and press. Do it again whenever the iPad moves.":
    "いつもの姿勢で、落ち着いた表情で画面を見て押してください。iPadを動かしたら、もう一度押してください。",
  "On-screen avatar": "画面上のアバター",
  "MIT, Sricharan Chiruvolu. How a tracked face becomes an avatar's mouth and gaze, for you on screen.":
    "MIT、Sricharan Chiruvolu。トラッキングした顔をアバターの口と視線に変える計算（画面に出るあなた）。",
  "Same as Your avatar": "「あなたのアバター」と同じ",
  "Who you are on screen with your companion, sitting on their head or standing in the scene with them, and moving with your face. Switch it on in the Voice view's settings, under You on screen.":
    "コンパニオンと一緒に画面に映るあなたです。頭の上に座るか、同じシーンに立ち、あなたの顔に合わせて動きます。音声ビューの設定の「画面に出るあなた」でオンにします。",

  // ── Homework ────────────────────────────────────────────────────────────
  "%s of %s": "%s / %s",
  "Type the line: %s": "この文を入力: %s",
  "Every character counts. One wrong key wipes the line.": "一文字も間違えられません。キーを一つ間違えると、その行は消えます。",
  "Press Enter at the end of a line. Small slips are fine.": "行の終わりで Enter を押します。小さな間違いは大丈夫です。",
  "Press Enter at the end of a line. Capitals and punctuation don't matter.": "行の終わりで Enter を押します。大文字・小文字と句読点は問いません。",
  "Spark": "ときめき",
  "Moves": "手数",
  "moves +%s": "手数 +%s",
  "Right!": "正解！",
  "Not quite.": "残念。",
  "Next": "次へ",
  "Finish": "終わる",
  "%s of %s right. You need %s to pass.": "%s / %s 問正解。合格には %s 問必要です。",
  "Take it again": "もう一度受ける",
  "Delete \"%s\"?": "「%s」を削除しますか？",
  "No homework right now": "今は宿題がありません",
  "Your companions set it when they feel like it, or when you ask: \"give me something to do\".":
    "コンパニオンが出したくなったとき、または「何か宿題を出して」と頼んだときに届きます。",
  "Turn on Homework for a companion on the Companions tab, and they can set you some.":
    "「コンパニオン」タブで宿題をオンにすると、そのコンパニオンが宿題を出せるようになります。",
  "Open Companions": "コンパニオンを開く",
  "Handed in": "提出済み",
  "Was due %s": "期限切れ（%s）",
  "Due %s": "期限: %s",
  "Sealed picture": "封印された絵",
  "Sealed letter": "封をした手紙",
  "All homework": "宿題一覧",
  "Skip": "スキップ",
  "Yours when you finish. It clears a little as you go.": "終わればあなたのものです。進むほど少しずつはっきりします。",
  "A letter, for when you finish.": "終わったら読める手紙です。",
  "%s knows. Listen.": "%s に伝わりました。聞いてみましょう。",
  "%s couldn't answer just now, and will hear about it when you next talk.": "%s は今は返事ができませんでした。次に話すときに伝わります。",
  "%s is writing": "%s が入力中",
  "Answer in chat": "チャットで返事する",
  "%s lines written": "%s 行書きました",
  "%s points, on try %s": "%s 点（%s 回目）",
  "%s of %s right": "%s / %s 問正解",
  "Done!": "できました！",
  "Open the letter": "手紙を開ける",
  "New homework from %s: %s": "%s から新しい宿題: %s",
  "%s wrote to you about your homework.": "%s から宿題について返事が来ました。",
  "(hidden: open it in the Homework tab)": "（非表示: 「宿題」タブで開いてください）",
  "(private)": "（非公開）",
  "Homework done: %s": "宿題完了: %s",
  "Homework": "宿題",
  "Let them set homework": "宿題を出せるようにする",
  "Goes into the companion's prompt after a short explanation of how homework works. Say what they should use it for, how strict they are, and what is worth earning.":
    "宿題の仕組みの短い説明に続けて、コンパニオンのプロンプトに入ります。何のために使うか、どのくらい厳しいか、何をごほうびにするかを書いてください。",
  "How they use it": "使い方",
  "Leave empty to let them work it out from the tool alone.": "空欄の場合、ツールの説明だけをもとに自分で判断します。",
  "Write lines": "書き取り",
  "Puzzle": "パズル",
  "Quiz": "クイズ",
  "Normal": "ふつう",
  "Skipped": "スキップ",
  "Taken back": "取り下げ",
  "Fever!": "フィーバー！",
  "Clear this many of them, in as many moves as you like: points and a move back.": "この数だけ消すと、得点と手数がもらえます。何手かかってもかまいません。",
  "wants": "のお願い",
  "Match hearts to raise it: everything after scores more. Full, it is fever: double points for a few moves.": "ハートをそろえると上がり、そのあとの得点が増えます。いっぱいになるとフィーバー。数手のあいだ得点が 2 倍です。",
  "The puzzle board": "パズルの盤面",
  "Drag a token along its row or column, as far as you like, to line up three or more.": "コマを行か列に沿って好きなだけドラッグし、3 つ以上そろえます。",
  "raises the spark: more points from then on": "ときめきが上がり、以後の得点アップ",
  "gives moves back": "手数が戻る",
  "pays for gifts": "プレゼントに使える",
  "mends a broken heart": "割れたハートを一つ直す",
  "the most points": "いちばん高得点",
  "costs points and spark": "得点とときめきが減る",
  "Four in a row leave a charged token that clears its row and column. Five leave one that takes every token of its kind.": "4 つそろえると、行と列をまとめて消す光るコマが残ります。5 つなら、同じ種類を全部消すコマになります。",
  "Out of moves": "手数がなくなりました",
  "%s points short.": "あと %s 点でした。",
  "You did it!": "やったね！",
  "Match moons to fill it, then spend it on gifts.": "月をそろえるとたまり、プレゼントに使えます。",
  "How to play": "遊び方",
  "%s lives left": "残りライフ %s",
  "Shielded!": "守られた！",
  "of %s% uncovered": "/ %s% めくる",
  "The covered picture": "覆われた絵",
  "Arrow keys or WASD, or hold the mouse button (or a finger) where the butterfly should go.": "矢印キーか WASD、または蝶の行き先でマウスボタン（か指）を押し続けて動かします。",
  "Cut into the velvet and back out: the side without the spirit comes off. Stop halfway, and the cut burns up.": "ベルベットに切り込んで外に戻ると、精霊のいない側がはがれます。途中で止まると、切れ目が燃えてしまいます。",
  "The jealous one": "やきもち焼き",
  "The spirit comes after you whenever you are cutting.": "切っているあいだ、精霊が追いかけてきます。",
  "Two spirits": "ふたりの精霊",
  "Two of them under the velvet. Cut them apart, and the one with less room is caught.": "ベルベットの下に精霊がふたり。切り離すと、狭いほうにいる精霊がつかまります。",
  "Mending velvet": "よみがえるベルベット",
  "The velvet grows back while you play. Don't dawdle.": "遊んでいるあいだにベルベットが元に戻っていきます。のんびりは禁物です。",
  "Lights out": "消灯",
  "You only see what is near the butterfly. Watch for a glint of the spirit.": "見えるのは蝶のまわりだけ。精霊がちらりと光る瞬間を見逃さないで。",
  "Against the clock": "時間との勝負",
  "The clock is running. Every cut wins you some time back.": "制限時間つきです。切るたびに少し時間が戻ります。",
  "Thorn garden": "いばらの庭",
  "One thorn more, and another each time you get further.": "とげが一つ多く、進むたびにまた増えます。",
  "Seconds": "秒",
  "Out of time": "時間切れ",
  "In a row": "連続",
  "%s in a row!": "%s 連続！",
  "%s to go!": "あと %s！",
  "Lines in a row without a slip": "間違えずに続けて書けた行数",
  "Words a minute, on the last line": "直前の行の速さ（1 分あたりの単語数）",
  "right": "問正解",
  "What glows red can hurt you right now:": "赤く光っているものは、今あなたを傷つけます:",
  "while you cut, if it touches you or the cut": "切っているあいだ、あなたか線に触れたとき",
  "while you are out in the open": "めくれた場所にいるあいだ",
  "Uncover %s's portrait, and their kiss takes off a patch for you.": "%s の肖像をめくると、投げキッスが一部をはがしてくれます。",
  "It sleeps": "精霊が眠る",
  "A life": "ライフ",
  "A shield": "シールド",
  "No lives left": "ライフがなくなりました",
  "%s% uncovered, %s% needed.": "%s% めくりました。必要なのは %s% です。",
  "Caught!": "つかまえた！",
  "Mwah!": "チュッ！",
  "Faster!": "加速！",
  "It touched your cut!": "線に触れられた！",
  "It got you!": "つかまった！",
  "Thorns!": "とげに当たった！",
  "Too slow!": "遅すぎた！",
  "It sleeps!": "眠った！",
  "A life!": "ライフ！",
  "Sealed video": "封印された動画",
  "Skip this homework? %s will hear about it right away, and anything sealed stays sealed.": "この宿題をスキップしますか？%s にはすぐに伝わり、封印されたものは開きません。",
  "Skipped.": "スキップしました。",
  "%s% uncovered, on try %s": "%s% めくりました（%s 回目）",
  "Homework skipped: %s": "宿題スキップ: %s",
  "Little tasks they set you: lines to write out, a match-3 puzzle, a quiz they wrote, a covered picture or video to unveil, or a shooter with them as the hero, with rewards sealed inside.": "コンパニオンがあなたに出す小さな課題です。文の書き取り、マッチ 3 パズル、手作りのクイズ、覆われた絵や動画をめくるゲーム、コンパニオンが主人公のシューティングがあり、ごほうびを封入できます。",
  "What they can set": "出してよい宿題",
  "They give you a line to type out a number of times.": "決められた文を、決められた回数だけ入力します。",
  "A match-3 game to a target score, with them beside the board.": "目標スコアを目指すマッチ 3 パズル。コンパニオンが盤面の横にいます。",
  "Multiple choice questions they write.": "コンパニオンが作る選択式のクイズです。",
  "Cut a covered picture or video free, piece by piece. Needs Image & video tools.": "覆われた絵や動画を少しずつ切り出します。画像・動画ツールが必要です。",
  "A shooter with them as the hero: levels, powers, bosses, and a high score to beat.": "コンパニオンが主人公のシューティング。レベル、パワー、ボス、そしてハイスコアがあります。",
  "Punctuation counts": "句読点も判定する",
  "Off, commas, full stops and the like fill themselves in: only the letters count.": "オフにすると、読点や句点などは自動で入り、文字だけで判定します。",
  "Every letter counts. One wrong key wipes the line.": "一文字も間違えられません。文字を一つ間違えると、その行は消えます。",
  "Heart Rush": "ハートラッシュ",
  "Heartbreaker": "ハートブレイカー",
  "Level %s": "レベル %s",
  "Someone big is coming...": "大物が近づいています...",
  "Second chance!": "もう一度！",
  "The skyway": "空の道",
  "Level": "レベル",
  "High score": "ハイスコア",
  "Space": "スペースキー",
  "Level %s cleared!": "レベル %s クリア！",
  "Keep going": "先へ進む",
  "What a run!": "すごい走り！",
  "Down, not out": "まだまだこれから",
  "Level %s, %s points.": "レベル %s、%s 点。",
  "A new high score!": "ハイスコア更新！",
  "Run again": "もう一度走る",
  "%s runs and shoots by themselves. You steer: move the mouse, drag a finger, or use the arrow keys.": "%s は自動で走って撃ちます。あなたの役目は左右の操作です。マウスを動かすか、指でなぞるか、矢印キーを使います。",
  "Copies shoot along. Lose them all and the run is over.": "分身も一緒に撃ちます。全員いなくなると終わりです。",
  "Shoot chests open for a boost.": "宝箱は撃って開けると強化されます。",
  "A full weapon evolves if you have the power shown next to it.": "最大になった武器は、横に出ているパワーを持っていると進化します。",
  "At a fortress, Charge! sends copies in and draws its fire: E, or the button.": "要塞では「突撃！」で分身を送り込み、砲撃を引きつけます。E キーかボタンで。",
  "Get as far as you can.": "できるだけ遠くまで進みましょう。",
  "Clear level %s to finish.": "レベル %s をクリアすると完了です。",
  "Level %s beaten on run %s. High score: %s": "レベル %s を %s 回目でクリア。ハイスコア: %s",
  "Play for the high score": "ハイスコアを目指す",
  "The way splits!": "道が分かれる！",
  "It is about to lose its temper!": "そろそろ怒りそう！",
  "It is furious!": "激怒している！",
  "Everything comes faster now.": "ここからは何もかも速くなります。",
  "Space, or the right mouse button": "スペースキーか右クリック",
  "Next: %s": "次: %s",
  "Rare": "レア",
  "Other cards": "引き直す",
  "One more power": "パワーをもう 1 つ",
  "Paused": "一時停止中",
  "%s is in another window. Bring them back here to go on.": "%s は別のウィンドウにいます。続けるには、ここへ戻してください。",
  "Go on": "続ける",
  "Start over": "最初から",
  "Gates add copies or take them. Shoot at one: its number climbs, and red ones turn blue.": "ゲートは分身を増やしたり減らしたりします。撃つと数字がどんどん上がり、赤いゲートは青に変わります。",
  "Your shots only reach so far. Take care of what is about to get to you.": "弾の届く距離には限りがあります。すぐ近くまで来たものから片付けましょう。",
  "Where the way splits, pick a side. More skulls, more to win.": "道が分かれたら、どちらかを選びます。ドクロが多いほど見返りも大きくなります。",
  "Coins buy other cards, or one more, in this run.": "コインを使うと、カードの引き直しや追加ができます。この回だけ有効です。",
  "%s, once it is charged: Space, the right mouse button, or its own.": "%s はたまったら使えます。スペースキー、右クリック、またはボタンで。",
  "Pause (Esc)": "一時停止 (Esc)",
  "Your result isn't saved yet. Trying again…": "結果がまだ保存されていません。もう一度試しています…",
  "Glass heart": "ガラスのハート",
  "Shots hit 60% harder. Running into things costs double.": "弾の威力が 60% 上がります。ぶつかったときの被害は 2 倍です。",
  "Lone stars": "孤高のスター",
  "Never more than 40 of you, and each hits more than twice as hard.": "人数は 40 人までになり、一人ひとりの威力が 2 倍以上になります。",
  "Magnet": "磁石",
  "Everything you pick up counts twice. Enemies come at you faster.": "拾ったものの効果が 2 倍になります。敵も速く寄ってきます。",
  "Pact": "契約",
  "Almost a third of you leave. Two more powers, now.": "約 3 割が去ります。代わりに、今すぐパワーを 2 つ選べます。",
  "Armoured": "重装甲",
  "Straight shots do half. Explosions, beams and whatever aims for itself do not mind.": "まっすぐ飛ぶ弾は威力が半分です。爆発、ビーム、自動で狙う攻撃はそのまま効きます。",
  "Swift": "俊足",
  "They come faster.": "敵が速く迫ってきます。",
  "Swarm": "大群",
  "Many more of them, and weaker.": "数がずっと多く、一体ずつは弱めです。",
  "Warded": "結界",
  "Whatever aims for itself does half. Straight shots do not mind.": "自動で狙う攻撃は威力が半分です。まっすぐ飛ぶ弾はそのまま効きます。",
  "Takes hits for you.": "攻撃を代わりに受け止めます。",
  "The nest": "巣",
  "A swarm, and a chest of copies behind it.": "群れの奥に、分身の入った宝箱があります。",
  "The quiet way": "静かな道",
  "Nobody about, and a few copies.": "敵はいません。分身が少し増えます。",
  "The armoury": "武器庫",
  "Break the crate for double fire. Don't run into it.": "木箱を壊すと連射が 2 倍になります。ぶつからないように。",
  "The champion": "強敵",
  "Beat it before the way ends for a rare power.": "道が終わる前に倒すと、レアなパワーが手に入ります。",
  "The spikes": "とげの道",
  "Coins between the blows.": "降ってくる攻撃の合間に、コインを拾えます。",
  "Watch the order!": "順番を覚えて！",
  "Shoot the red ones, catch the green ones!": "赤は撃って、緑は受け取って！",
  "Silver throws shots back. Step aside!": "銀色の間は弾がはね返る。よけて！",
  "Rapid fire": "連射",
  "Everyone shoots faster.": "全員の撃つ速さが上がります。",
  "Stronger shots": "強い弾",
  "Every shot hits harder.": "一発の威力が上がります。",
  "Split shot": "拡散弾",
  "More shots, fanning out to the sides.": "左右に広がる弾が増えます。",
  "Little helpers": "小さな助っ人",
  "Flying helpers that aim for themselves.": "自分で狙って撃つ、空飛ぶ助っ人です。",
  "Falling stars": "流れ星",
  "Hearts drop from the sky on whatever is there.": "敵のいるところへ、空からハートが落ちてきます。",
  "Heart beam": "ハートビーム",
  "A beam that burns through everything ahead of you.": "正面のものをすべて焼き払うビームです。",
  "Wider reach": "広い範囲",
  "Explosions, beams and hearts reach further.": "爆発、ビーム、ハートの届く範囲が広がります。",
  "Lucky hits": "会心の一撃",
  "Some shots hit two and a half times as hard.": "ときどき威力が 2.5 倍になります。",
  "Coin magnet": "コイン磁石",
  "More coins, and they come to you.": "コインが増え、向こうから寄ってきます。",
  "Reinforcements": "援軍",
  "Three more copies at the start of every level.": "レベルの始めに分身が 3 人増えます。",
  "Quick charge": "急速チャージ",
  "The special move fills up faster.": "必殺技が早くたまります。",
  "Heart storm": "ハートの嵐",
  "Six ways at once, and right through.": "左右に 6 発ずつ、貫通します。",
  "Cupid's barrage": "キューピッドの一斉射撃",
  "Eight hearts at a time, with bigger blasts.": "一度に 8 発、爆発も大きくなります。",
  "Halo": "光の輪",
  "Spins faster and wipes out shots that come near.": "速く回り、近づく弾を消します。",
  "Thunderstorm": "雷雨",
  "Lightning strikes on its own, wherever they are.": "敵がどこにいても、雷がひとりでに落ちます。",
  "Absolute zero": "絶対零度",
  "Everything all but stops, and shots shatter.": "ほとんどすべてが止まり、弾は砕けます。",
  "Wingmates": "頼れる相棒",
  "Stronger shots that go right through.": "弾が強くなり、貫通します。",
  "Star shower": "流星群",
  "The whole sky comes down.": "空がまるごと降ってきます。",
  "Prism": "プリズム",
  "Twice as wide, and it burns shots away.": "幅が 2 倍になり、弾も焼き払います。",
  "Chain reaction": "連鎖反応",
  "One goes, they all go.": "一体が爆発すれば、みんな爆発します。",
  "Piercing shots": "貫通弾",
  "Shots go on through one more enemy.": "弾がもう一体の敵を貫きます。",
  "Homing hearts": "追尾ハート",
  "Hearts that find their own target and blow up.": "自分で標的を見つけて爆発するハートです。",
  "Circling hearts": "まわるハート",
  "Hearts that spin around you and hit what comes close.": "まわりを回って、近づくものに当たるハートです。",
  "Shield": "シールド",
  "Takes a hit for you, then charges up again.": "一度だけ攻撃を受け止め、またたまります。",
  "Lightning": "稲妻",
  "Hits can jump to the enemies around.": "当たると、まわりの敵にも飛び移ることがあります。",
  "Explosions": "爆発",
  "Beaten enemies go off and take their neighbours along.": "倒した敵が爆発し、近くの敵を巻き込みます。",
  "Frost": "氷",
  "Every few seconds, everything slows down.": "数秒ごとに、すべての敵が遅くなります。",
  "More of me": "もっと分身",
  "More copies join at once.": "分身がすぐに増えます。",
  "Second chance": "もう一度",
  "The next time you all fall, you get up again.": "次に全員倒れたとき、もう一度立ち上がります。",
  "Spyglass": "望遠鏡",
  "Your shots reach further.": "弾が遠くまで届きます。",
  "Spare batteries": "予備バッテリー",
  "Special weapons last longer.": "特殊武器が長持ちします。",
  "Heart hose": "ハート放射器",
  "Burns crowds": "群れを焼き払う",
  "Cupid's lance": "キューピッドの槍",
  "Through shields and lines": "盾も列も貫く",
  "Confetti cannon": "紙吹雪キャノン",
  "Blasts tight groups": "固まりを吹き飛ばす",
  "Kiss gatling": "キス・ガトリング",
  "Takes down big ones": "大物を倒す",
  "Cold shoulder": "冷たい態度",
  "Slows the fast ones": "速い敵を鈍らせる",
  "Do not disturb": "起こさないでください",
  "Throws shots back": "弾をはね返す",
  "Coming: %s": "接近中: %s",
  "They hide behind shields": "盾の後ろに隠れている",
  "From both sides": "両側から",
  "A wall": "壁",
  "A stampede": "暴走",
  "A flood of them": "大群",
  "Pop-ups, and more inside": "ポップアップ、中からさらに",
  "One that calls the others": "仲間を呼ぶ敵",
  "They shoot": "撃ってくる敵",
  "Big ones": "大物",
  "Before something big you can pick up one of two special weapons. Look at what is coming, and take the one that helps.": "大きな波の前に、2 つの特殊武器から 1 つを取れます。来るものを見て、役に立つほうを選びましょう。",
  "Orange shots and red ground cost you copies. Get out of their way, or shoot the small ones down.": "オレンジ色の弾と赤い地面に当たると分身が減ります。よけるか、小さい弾は撃ち落としてください。",
  "The Snooze Button": "スヌーズボタン",
  "Five more minutes. Forever.": "あと 5 分。永遠に。",
  "The Endless Scroll": "終わらないスクロール",
  "Just one more swipe.": "あと 1 回だけ。",
  "The Double Booking": "ダブルブッキング",
  "You are free at three, aren't you?": "3 時、空いてますよね？",
  "The Sleepless Moon": "眠らせない月",
  "Still awake? Good.": "まだ起きてる？ いいね。",
  "Alarms everywhere. Hold out!": "アラームだらけ。持ちこたえて！",
  "A fortress is in the way...": "要塞が道をふさいでいる…",
  "Hold out!": "持ちこたえて！",
  "They keep coming until the alarm stops.": "アラームが止まるまで次々に来ます。",
  "Bring it down!": "攻め落とせ！",
  "A star for half of it, one for the headquarters, one for everything.": "半分壊すと星 1 つ、本部で 1 つ、全部壊すともう 1 つ。",
  "Not a stone left. Two powers for that!": "跡形もなし。パワーを 2 つどうぞ！",
  "%s% of it is gone.": "%s% を壊しました。",
  "%s of 3 stars": "星 3 つのうち %s つ",
  "It reels! Give it everything!": "ふらついた！ 今のうちに全力で！",
  "Its chat bubbles protect it. Shoot them first!": "吹き出しがボスを守っています。先に撃って！",
  "Beat enemies to fill this up and pick a power.": "敵を倒してこれをためると、パワーを選べます。",
  "Up arrow, or E": "上矢印キーか E",
  "Charge!": "突撃！",
  "Pick a power!": "パワーを選んで！",
  "%s to pick": "あと %s 個",
  "Evolution!": "進化！",
  "Full, and with %s, it evolves.": "最大にして「%s」を持っていると進化します。",
  "Evolves %s once that is full.": "「%s」が最大になると進化させます。",
  "%s's pick: +3 copies": "%s のおすすめ: 分身 +3",
  "Level %s cleared: the homework is done.": "レベル %s クリア。宿題は完了です。",
  "The run goes on from here, and gets harder. How far can you get?": "道はまだ続き、だんだん難しくなります。どこまで行けますか？",
  "Guard": "ガード",
  "Medic": "メディック",
  "Brings copies back.": "分身を呼び戻します。",
  "Bomber": "ボマー",
  "Throws bombs over walls.": "壁の向こうへ爆弾を投げます。",
  "Sniper": "スナイパー",
  "Picks off the toughest.": "いちばん手ごわい敵を狙います。",
  "Coins": "コイン",
  "Back": "戻る",
  "Lets the companion use assign_homework and manage_homework in calls and chat. The app checks the homework, so they know when you have really done it, and they hear about it right away when you finish or skip a piece. They can seal a picture, a video or a letter inside as a reward: pictures and videos are generated when the homework is set (needs Image & video tools, billed like any other).": "コンパニオンが通話やチャットで assign_homework と manage_homework を使えるようにします。宿題はアプリが確認するので、本当に終わらせたかどうかがコンパニオンに分かり、終わらせたときもスキップしたときもすぐに伝わります。ごほうびとして絵、動画、手紙を封入できます。絵と動画は宿題を出すときに生成されます（画像・動画ツールが必要で、通常と同じく課金されます）。",
  "Unveiling": "めくりゲーム",
  "Sweet!": "いいね！",
  "Lovely!": "すてき！",
  "Dazzling!": "まぶしい！",
  "Breathtaking!": "息をのむ！",
  "Heartstopping!": "心臓が止まりそう！",
  "Music box": "オルゴール",
  "Stirs the whole board up.": "盤面全体をかき混ぜます。",
  "Perfume": "香水",
  "The next move scores triple.": "次の一手の得点が 3 倍になります。",
  "Rose": "バラ",
  "Turns every broken heart into a heart.": "割れたハートをすべてハートに変えます。",
  "Homework games": "宿題のゲーム",
  "The games' music and sound effects were made with it (the pictures with Grok Imagine). They are part of the games, not covered by the MIT licence.": "ゲームの音楽と効果音の制作に使いました（絵は Grok Imagine）。ゲームの一部であり、MIT ライセンスの対象外です。",
};
