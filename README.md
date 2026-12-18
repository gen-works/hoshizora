# あの日の星空 Ver.1.1

指定した日時に、世界8地域23地点から見える昼夜の空を再現する無料のWebアプリです。初回は **東京、アクセス当日の現地21:00、南向き、仰角24°、60倍速** です。再訪時は前回の地点を使用します。

## 開き方と操作

1. Ver.1.1のZIPを展開し、`hoshizora/docs/index.html` をChromeやFirefoxなどで開きます。インターネット接続なしで表示できます。
2. 星空の下の「北・東・南・西」を押すと、その方角の空に移動します。ボタンは仰角24°に戻るので、天頂を見ているときにも地平線の方を向けます。
3. 星空を左右にドラッグすると、360°見回せます。下へ引くと空の高い方を見上げ、上へ引くと地平線の方を向きます。視点の高さは地平線の0°から天頂の90°までです。PCでは星空にフォーカスして矢印キーでも操作できます。
4. 「没入モード」を押すと星空が画面いっぱいに広がります。日時は分まで、観測地点は小さく表示され、再生・速度・ガイドは引き続き操作できます。「通常に戻る」か、PCでEscを押すと通常モードに戻ります。端末がブラウザの全画面表示に対応していない場合は、ブラウザの表示領域全体に広がります。
5. 再生速度は1倍・10倍・30倍・60倍・120倍から選べます。再生中は切り替えた瞬間の時刻から新しい速度で進みます。「日時リセット」は、ページを開いた瞬間を現在の観測地点で換算した日付の21:00に戻り、一時停止します。速度、視点、ガイドは維持します。
6. 星空の下の「観測条件」で地域・観測地点・日付・現地時刻を選ぶと自動で反映されます。地域を変えると先頭の地点が選ばれます。通常時は直前の現地年月日と時分秒を保ったまま、移動先の時刻に換算します。「ガイド表示」で、星座線・星座名・恒星名・天体名・天の極・流星群の放射点を個別に切り替えられます。「天体名」は太陽・月・惑星の名前をまとめて切り替えます。
7. 「今の空」は選択中の地点で端末の実時刻に合わせ、1倍で再生します。その状態で地点を変えると同じ瞬間を移動先の現地時刻で表示します。別のアプリやタブから戻ると端末の時計に追いつきます。一時停止、日時指定、速度変更を行うと通常の再生に戻ります。「今夜の空」は、その地点の当日21:00に移動して60倍に設定し、再生中か一時停止中かは維持します。

方角・ドラッグ・没入モードの操作中も、観測日時の進み方、観測地点、再生状態、速度、ガイドの設定を保ちます。

### すぐに試せる観測条件

いずれも都市は那覇、時刻は日本標準時です。「一時停止」を押してから条件を反映すると、その時刻で確認できます。

| 日付と時刻 | 方角 | 見えるもの |
| --- | --- | --- |
| 2026年3月20日 06:20 | 東 | 春分ごろの朝焼け。120倍で再生すると日の出へ進む |
| 2026年3月20日 18:15 | 西 | 夕日と、その後に明るい恒星から現れる様子 |
| 2026年12月21日 12:00 | 南 | 冬の青空と太陽 |
| 2026年11月17日 16:00 | 東 | 昼の空の月。明るい側は太陽の方向を向く |
| 2026年11月29日 01:00 | 東 | 火星と木星の色・明るさの違い |

スマートフォン幅を PC 版 Chrome で確認するには、開発者ツールのスマートフォンのアイコンを使います。実機で確認する場合は、PC とスマートフォンを同じネットワークに接続します。Python が入っている PC で、展開した `hoshizora` フォルダから `python3 -m http.server 8000 --bind 0.0.0.0 --directory docs` を実行し、スマートフォンのブラウザで `http://PCのローカルIPアドレス:8000/` を開きます。確認が終わったら PC のターミナルで Ctrl+C を押します。

## GitHub Pagesの公開と更新

公開先は `https://gen-works.github.io/hoshizora/` です。公開版はVer.1.1です。Ver.1.2の段階Aはレビュー中です。変更内容は [CHANGELOG.md](CHANGELOG.md) に記録しています。

1. 受け入れ検証ではZIPを展開し、`docs/index.html` で動作を確認します。GitHubへ反映するファイルは `docs/`、`tools/`、`README.md`、`SECURITY.md`、`CHANGELOG.md` です。`docs/.nojekyll` も含めます。
2. 運営者が受け入れ確認を終え、別途承認した後に作業ブランチをGitHubに送り、`main` 宛てのPull Requestを作成します。差分とテスト結果を確認してから取り込みます。
3. GitHub Pagesの公開元は **Settings → Pages** の **Deploy from a branch**、**main /docs** です。**Enforce HTTPS** を有効にします。以後の更新も作業ブランチからPull Requestで反映します。 [GitHub Pagesの公開元を設定する](https://docs.github.com/ja/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

### 公開前の確認

- `docs/privacy.html` に、運営者gen-works、問い合わせメール、保持期間2か月、制定日2026年12月6日、更新日2026年12月11日を掲載しています。
- GA4の測定IDが `G-MS0MQBBWB9` で本番サイトのウェブストリームに対応していること、拡張計測がOFFであることを確認します。Googleシグナルや広告のパーソナライズ、Google Adsとの連携など、広告目的の設定が有効になっていないことも確認します。
- GA4管理画面の **データの収集と修正 → データ保持** が2か月であることを確認します。サイトのCookie有効期限60日とは別の設定です。 [Google Analyticsのデータ保持](https://support.google.com/analytics/answer/7667196?hl=ja)

### 公開後の検索設定

- TOP、紹介ページ `/hoshizora/about/`、`/hoshizora/sitemap.xml`、OGP画像のHTTPS公開とHTTP 200を確認します。TOPと紹介ページの正規URLをサイトマップに載せています。
- Search Consoleで `https://gen-works.github.io/hoshizora/` をURLプレフィックスとして登録します。公開後、TOPの静的HTMLに追加した `google-site-verification` タグで所有権を確認し、サイトマップを送信してTOP・紹介ページのURL検査を行います。確認後も、以降のバージョンアップでこのタグを維持します。
- Schema Markup Validatorで `WebSite`、`WebApplication`、`AboutPage` を確認します。構造化データはMicrodataで記述しています。検索への登録や表示は検索サービスの判断に委ねられます。

### GA4の計測仕様

- 許可するページは `https://gen-works.github.io/hoshizora/` と `https://gen-works.github.io/hoshizora/index.html` のみです。本番判定はHTTPSのオリジンと上記のパスで行い、クエリやフラグメント付きでも同意案内を表示します。この本番用ファイルは、ローカル起動、LAN、開発・テスト先、紹介ページ、ポリシーページでGoogleタグを読み込みません。Netlify用の計測は専用ビルドに分離しています。
- Basic Consent Mode v2を採用します。最初は4項目すべてを拒否として扱い、明示した同意を保存・読み戻しできた場合にだけ `gtag.js` を要求します。タグに4項目のデフォルト拒否を渡した後、`analytics_storage` のみ許可します。Google Tag Managerは使いません。同意前やタグ読み込み中の操作は保存しません。 [Googleの同意モード実装ガイド](https://developers.google.com/tag-platform/security/guides/consent)
- 初期ページビューは1文書につき1回送り、訪問とエンゲージメントはGA4標準の集計に任せます。ページURLとタイトルは固定値です。参照元は、HTTP(S)のオリジン（通信方式とホスト、必要な場合のポート）のみを渡し、不明時は省略します。パス・クエリ・フラグメント・認証情報は渡しません。自動計測の既定値にも加工前の参照元を使わせないよう、タグを読む前に `document.referrer` を安全な値へ置き換えます。置き換えができない環境では計測を開始しません。タグの読み込み時にはHTTPの参照元ヘッダーを付けません。広告向けの3同意項目、Googleシグナル、広告パーソナライズは無効です。独自のUser-IDを使用しません。
- 選択結果だけを `localStorage` に保持します。拒否の保存に失敗した場合は、そのタブの `sessionStorage` にも拒否を保存します。拒否または撤回時はGoogleの計測停止フラグで以降の送信を止めます。Cookieは `hoshizora` という接頭辞、ホスト限定、`/hoshizora/` のパス、60日の設定を使います。撤回時はこのサイトの解析用Cookieを削除します。タグを要求済みの場合は、停止状態でページを再読み込みします。その際は保存された地点を復元し、日時と視点を初期化します。タグの接続に失敗した場合もアプリを使えます。
- クエリ・フラグメント付きのページや、詳細な参照元を持つページでは、同意後に安全なURLの文書へ移動してからタグを読みます。開き直した画面は、ブラウザに保存された観測地点で初期日時・初期視点を表示します。ページURLは常に `https://gen-works.github.io/hoshizora/` をGA4に渡します。移動先へ引き継ぐ許可済みUTMと参照元オリジンは、同意後にそのタブへ一時保存し、一度読み取って削除します。有効期間は30秒です。URL、保存状態、ナビゲーション情報の安全性を確認できない場合、計測を停止します。 [Googleタグのキャンペーン項目](https://developers.google.com/analytics/devguides/collection/ga4/reference/config)
- 許可するUTMは、`utm_source` の `github`、`x`、`instagram`、`newsletter`、`note`、`chatgpt.com`、`utm_medium` の `social`、`referral`、`email`、`utm_campaign` の `launch`、`ver_1_0_1` です。大文字小文字を区別し、同じ項目が複数ある場合は除外します。その他の項目と値は送信しません。許可値はGA4の `campaign_source`、`campaign_medium`、`campaign_name` として渡します。
- 次の9イベントに、観測値や操作対象を示す独自パラメータは付きません。入力途中・無効な入力、自動再生、連続ドラッグ、値が変わらない再操作は計測しません。ショートカットから付随する日時・速度変更を重複して計測しません。

| イベント名 | 計測する操作 |
| --- | --- |
| `date_change` | 有効な日付変更が確定した |
| `time_change` | 有効な現地時刻変更が確定した |
| `location_change` | 観測地点が変わった。地域選択で自動変更した場合も1回。保存地点の復元は計測対象外 |
| `direction_change` | 東西南北のボタンで別の方角を指定した |
| `speed_change` | 再生速度が変わった |
| `immersive_mode_enter` | 没入モードに入った |
| `guide_toggle` | ガイドのON/OFFが変わった |
| `now_sky_select` | 「今の空」を選んだ |
| `tonight_sky_select` | 「今夜の空」を選んだ |

### 公開後にGA4を確認する

1. Chromeのシークレットウィンドウで本番URLを開き、開発者ツールの **Network** を表示します。ログの保持をONにして、`gtag/js`・`collect` を確認します。選択前と「アクセス解析を許可しない」の後は、どちらも記録されません。拒否後の再読み込みでも案内は再表示されません。
2. フッターの「アクセス解析の設定」で「アクセス解析を許可する」を押します。Googleタグの読み込みと `page_view` が1回ずつ見え、GA4の **リアルタイム** に反映されることを確認します。速度などを変更し、期待したイベント名だけが出ることを確認します。
3. `collect` のクエリまたはリクエスト本文で、`en`（イベント名）、`dl`（ページURL）、`dr`（参照元）、`dt`（ページタイトル）を確認します。入力した日時・地点・座標・経線が含まれず、参照元は直接アクセスなら空または省略、リンクから訪問した場合は取得できたオリジンのみであることを確認します。`session_start` や `user_engagement` も対象です。流入元はGA4の **トラフィック獲得** でも確認します。`?utm_source=note&utm_medium=referral&utm_campaign=launch&extra=example#test` 付きでも別のシークレットセッションで確認します。許可後の `dl` とブラウザのURLが正規URLになり、許可した分類だけが流入元に反映されることを確認します。
4. 同じ設定から拒否します。再読み込みの後、新しいGoogleタグや `collect` が発生せず、**Application → Cookies** からこのアプリの `hoshizora_ga` とストリーム用Cookieが消えたことを確認します。開発者ツールが記録した古い送信と、撤回後の新しい送信は時刻で区別できます。

### セキュリティ対策

CSPを星空ページとプライバシーポリシーに追加しています。観測条件の入力欄はHTMLのフォームを使わず、JavaScriptが確定済みの値を検証して反映します。プライバシーポリシーには、流入元のオリジン、GitHub PagesのIPアドレス記録、問い合わせ情報の利用目的と開示・削除の窓口を記載しています。制限の範囲、ライブラリの検証、脆弱性を見つけた場合の連絡方法は `SECURITY.md` を参照してください。 [GoogleのCSPガイド](https://developers.google.com/tag-platform/security/guides/csp) · [GitHub PagesのIPアドレス記録](https://docs.github.com/ja/pages/getting-started-with-github-pages/what-is-github-pages)

## NetlifyのPR検証環境

GitHub Pagesの本番は引き続き `main /docs` とGA4 `G-MS0MQBBWB9` を使います。Netlifyは `netlify.toml` のコマンドで `docs` を読み、公開用ファイルを `.netlify-preview/` に生成します。このディレクトリはGit管理対象外です。

| 開くURL | 表示 | GA4 |
| --- | --- | --- |
| GitHub Pagesの正規TOP | 本番 | `G-MS0MQBBWB9` |
| 構成したNetlifyプロジェクトの `deploy-preview-<PR番号>--<プロジェクト名>.netlify.app` のTOP | 開発プレビュー、PR番号、コミットID | 同意後に `G-HBPGF5HYFC` |
| 有効なプレビューの個別デプロイURL | 同じ開発プレビュー、PR番号、コミットID | 停止 |
| プロジェクトの通常URL | PRのプレビューへ誘導する案内、取得できる場合はコミットID | 停止 |
| ローカル、別プロジェクト、別PR、その他のエイリアス | 配信されているファイルに準拠 | 停止 |

Netlifyの出力には、既存のCSPを保持し、プレビューの公開応答にもCSPを付けます。全ページのmeta robotsと全パスの `X-Robots-Tag` で `noindex, nofollow` を付けます。所有権確認タグ、本番のcanonical・OGP・構造化データ、サイトマップはNetlify出力から外します。noindexは検索エンジン向けの指定です。URLを知る人に見せられる検証内容だけを置いてください。

ビルドはNetlifyが提供する `NETLIFY`、`CONTEXT`、`PULL_REQUEST`、`REPOSITORY_URL`、`SITE_NAME`、`SITE_ID`、`REVIEW_ID`、`COMMIT_REF`、`DEPLOY_ID`、`URL`、`DEPLOY_PRIME_URL`、`DEPLOY_URL` を照合します。照合に使うプロジェクト名とIDは管理画面で設定します。通常・ブランチビルドでは案内だけを生成し、Deploy Previewの照合に失敗するとビルドを停止します。ブラウザでの計測は、そのビルドに固定した1つのHTTPSオリジンと `/`・`/index.html` に限られます。 [Netlifyのビルド環境変数](https://docs.netlify.com/build/configure-builds/environment-variables/)

検証用計測の同意、UTMの許可リスト、観測値の除外、Cookie削除、撤回の動作は本番と共通です。同意と一時保存のキー、Cookie接頭辞、測定IDは検証用に分けています。クエリの除去で読み直すときも検証用オリジン内で移動します。紹介ページとプライバシーポリシーでは計測しません。

### 初回連携の手順

1. NetlifyからGitHubを連携する際は、GitHub Appの対象を **Only select repositories** にし、`gen-works/hoshizora` だけを選びます。個人アクセストークンは不要です。
2. リポジトリをインポートする画面で、最初の **Deploy** を押す前に、Production branchを `main`、Base directoryを空欄、Build commandを `node tools/build_netlify_preview.cjs`、Publish directoryを `.netlify-preview` に明示設定します。画面で公開先を確定できない場合はその場でデプロイを開始せず、下記の案内ページを先に使います。初回の `main` にまだビルドスクリプトがなければ、コマンドが失敗し、初回公開も失敗する想定です。エラーを回避するために `docs` やリポジトリ直下を公開先に指定しないでください。
3. 先に通常URLを使える状態にする必要がある場合は、作業ブランチで `CONTEXT=production node tools/build_netlify_preview.cjs` を実行し、案内だけを含む `.netlify-preview/` をNetlifyの手動デプロイで新規プロジェクトへ配置します。続いて同じプロジェクトをGitHubに接続します。接続画面で手順2の設定を確認してから自動ビルドを開始します。
4. プロジェクトの実際のサブドメイン名とProject IDを確認し、次の環境変数を **Builds**／**Deploy Previews** スコープに設定します。例や仮の値では計測付きプレビューは生成されません。プロジェクトの標準 `netlify.app` URLを使い、この構成ではカスタムの自動デプロイサブドメインを設定しません。

   | 環境変数 | 設定値 |
   | --- | --- |
   | `HOSHIZORA_NETLIFY_SITE_NAME` | 通常URLの `.netlify.app` より前の実際のプロジェクト名 |
   | `HOSHIZORA_NETLIFY_SITE_ID` | NetlifyのProject ID（UUID） |

5. **Project configuration → Developer settings → Continuous deployment** で、ブランチデプロイは無効、Deploy Previewsは `main` 宛てPRに有効化します。**Untrusted deploys policy** は **Require approval** にし、未確認の第三者PRは承認しません。**Collaboration tools** でDeploy Previewsとブランチデプロイの **Netlify Drawer** をオフにします。Snippet injection、Netlifyのアクセス解析・監視用スクリプト、追加プラグインも有効にしません。Pretty URLsをオフにすると、計測の正規化に使う `/index.html` をそのまま確認できます。 [未信頼デプロイの承認](https://docs.netlify.com/deploy/deploy-overview/#untrusted-deploys-policy) · [Netlify Drawerの設定](https://docs.netlify.com/deploy/review-deploys/netlify-drawer-for-feedback/overview/#configure-the-netlify-drawer)
6. GA4側で検証ストリーム `G-HBPGF5HYFC` を確認します。本番を同じGoogleタグの送信先として紐付けず、同意・保持期間・拡張計測などの設定を確認します。Netlifyでは古いプレビューを標準の自動削除に任せます。公式案内では既定が30日、有料プランでは90日です。利用量と追加購入の設定も確認します。 [Netlifyの自動削除](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/#automatic-deploy-deletion)
7. 信頼できるPRでDeploy Previewを起動します。設定が不一致の場合はNetlifyのBuild logで変数の種類とURLの形式を確認し、プロジェクトの設定を修正します。検証完了後もGitHub Pagesの公開設定は変更せず運用します。

### テストと連携後の確認

- `node tools/verify_netlify_preview.cjs` は環境照合、別出力先、失敗時の生成物削除、通常URL用の案内、計測ID、プライバシー文面、SEO、元の `docs` の同一性を確認します。
- 既存の `tools/verify_analytics_browser.cjs` は本番とテスト用Deploy PreviewのURLに、ローカルのファイルを模擬配信します。9イベント、同意前・拒否・撤回、許可外UTM、通常・個別・別サイトのURLでの計測停止を検証します。Googleへ実際の計測を送信しません。
- Netlify連携後は、通常・PR・個別デプロイURLの応答ヘッダーとページのmeta robots、公開物に所有権確認タグ・サイトマップが含まれないこと、PRとコミットIDの表示を確認します。Networkで同意前・拒否・撤回後の通信停止、同意後の9イベントと検証用ID、別URLでの停止、Drawerなどの追加通信がないことを確認します。未信頼のPRが承認待ちになることと、自動削除設定も管理画面で確認します。

## 観測条件と星空のガイド

### 観測地点と時刻

| 地域 | 観測地点 |
| --- | --- |
| 日本 | 東京、那覇、札幌、大阪、福岡 |
| アジア | ソウル、台北、バンコク、シンガポール |
| オセアニア | シドニー、テカポ |
| ヨーロッパ | ロンドン、パリ、レイキャビク |
| 北米 | ニューヨーク、ロサンゼルス、ホノルル |
| 南米 | サンティアゴ、ウシュアイア |
| アフリカ | カイロ、ケープタウン |
| 極地 | 北極点、南極点 |

選べる現地日時は1900年1月1日から2100年12月31日までです。各地点の日時はIANAタイムゾーンを使って換算します。時差表示は分単位に丸めますが、計算では歴史的な秒単位の時差を維持します。夏時間などで存在しない現地時刻は確定できず、地点変更時に該当すると元の地点と日時を維持します。同じ現地時刻が2回ある場合は早い方を採用します。端末のタイムゾーンデータによって、歴史的・将来の規則が異なることがあります。 [IANA Time Zone Database](https://www.iana.org/time-zones)

両極点の時刻はUTCです。経度0°を観測者の計算基準に置き、経線0°・東経90°・180°・西経90°のショートカットを使えます。通常の地点から極点へ切り替えると0°経線、極点から通常の地点へ切り替えると南に向きます。極点間では同じ経線方向を保ちます。地点変更時の仰角は維持します。

ブラウザに保存する観測設定は、選んだ地点のIDだけです。解析同意とは独立し、日時や視点は再訪時に復元しません。ブラウザ設定からサイトデータを削除すると、保存済みの地点を消去できます。

国内5地点の座標は以前の版と同じです。国内の標高は国土地理院、海外の座標とタイムゾーンはGeoNamesで照合しました。GeoNamesの標高欄が空の13件は未取得で、当該データのDEM欄で補完していません。全地点で描画用の標高は0 mです。 [地点ごとの座標・標高・取得日・ライセンス](docs/licenses/observation-locations.md)

### 恒星名の表示

初回版で名前を付けていた恒星はアケルナル・アルナイル・ディフダ・フォーマルハウトの4個でした。初期条件のまま時間を進めると、翌日01:00の時点では4個とも視野から外れます。初回版には、Canvas の上端・下端に近い星の名前を一律に省く処理もありました。01:00でラベル候補がなくなる一方、恒星の計算と Canvas の描画が続いていたことを再現して確認しました。

第2回版では88恒星の日本語名を用意し、画面端の星でも名前を置ける場所を探すようにしました。再生の各描画で、その時刻に視野に入った星をラベル候補にし、明るい星の名前を先に配置します。画面が狭いときや名前が重なるときには一部を省きます。恒星が視野を外れた場合は、その星の名前も消えます。

### 星空と星座の表示

恒星の位置計算は初回版の Astronomy Engine 2.1.19 と HYG v4.1 を維持しています。カタログの固有運動、距離が有効な星の視差、光行差を反映し、観測地点における方位角と高度を求めます。恒星の見かけの等級を相対的な明るさに変換し、明るい恒星ほど明るく大きく表示します。

星座線は Stellarium Modern の HIP 番号の組を HYG の星に対応させています。星座名は見えている線の付近に配置します。星座線の定義は天文ソフトごとに異なり、ここでは Stellarium Modern のものを使っています。

## 視点と没入モードの仕組み

- **視点と星座線**。恒星の方位・高度の計算を引き継ぎ、描画では星への方向を三次元で回転して平面に投影します。遠近法により、向きを変えても星座線を星と一緒に動かせます。星座線を地平線と画面の境界で切り取るので、北の0°付近でも線が途切れたり画面の反対側に飛んだりしません。
- **地平線と方角**。視野に入るときは地平線と方角の目盛りを表示します。高い空を見上げて地平線が視野から外れても、方角と仰角は左上の表示で確認できます。画面の縦横比によって視野の広さが変わります。
- **再生と描画**。シミュレーション時刻の30秒ごとに天体の位置を計算し、間の位置は補間します。画面はブラウザが描けるタイミングに合わせ、PCでは最大60回程度、タッチ端末や狭い画面では最大30回程度を1秒あたりの目安にしています。描画にかかる時間にかかわらず、時刻は実際の経過時間に倍率を掛けて進みます。端末の負荷を抑えるため、Canvasの画素数にも上限を設けました。
- **没入モード**。同じ画面と操作部を使い、対応端末ではブラウザの全画面表示を試みます。利用できない場合もCSSで表示領域を埋めるので、視点や再生の設定を引き継いだまま鑑賞できます。この場合、アドレスバーが残る場合も、利用可能な高さとセーフエリアに合わせて星空と操作欄を表示します。

## Ver.1.2 段階Aの確認方法（未公開）

- 空の状態は太陽中心の幾何高度で区切ります。0°以上は昼、−6°以上は市民薄明、−12°以上は航海薄明、−18°より上は天文薄明、それ以下は夜です。現地の一日を通じて正なら白夜、負なら極夜を併記します。日付境界は現地時間で求め、24分割した区間で極値付近を再探索します。接線付近は終日表示を控えます。
- 「天の極」は初期ON。北極星とは別に地球の自転軸を投影します。地平線下や画面外の極を隠し、文字を置けない場合は省きます。
- 月光は照明率・高度・月からの角距離・太陽高度から求めた相対強度で、背景と暗い恒星に反映します。全体の月明かりは月が視野外でも有効です。月の周囲には同じ色のグラデーションを重ね、近くに限って光がにじむようにします。強さと範囲は円盤の倍率に依存しません。にじみで増える不透明度は最大7.5ポイントに抑え、範囲が画面と重なる場合にだけ描画します。月の中心が地平線以下なら影響はゼロです。月明かりは鑑賞用の近似です。
- 太陽と月の円盤は、距離から求めた見かけの角直径を全端末で3倍にして表示します。画面中央での直径は `2 × focal × tan(angularRadius) × 3` です。画面の周辺では接平面の投影に合わせて円盤が伸びます。
- PRプレビューで「東京で確認する」から観測条件を選ぶと、対象を中央に合わせて一時停止します。満月、三日月、近地点、遠地点、太陽（1月・7月）を確認できます。観測地点の保存と操作の計測は行いません。
- `node tools/verify_sky_conditions.cjs` で日付・薄明・極地・月光・視直径を確認します。別途Playwright CoreとFirefoxを用意し、`node tools/capture_discs.cjs ../disc-captures` で新規ディレクトリへ画像18枚と条件を出力します。1280・820・390px幅でガイドを消し、4つの月と1月・7月の太陽を撮影します。にじみの範囲外の画素、3倍表示、縦横切替、没入と復帰、120倍再生を確認します。
- `node tools/verify_event_data.cjs` で `tools/data/` の流星群基本・年別・彗星回帰・イベントの参照、期間、出典、承認、欠損理由を検査します。段階Bで流星群基本・年別マスターに採用値を収録しました。段階Cで彗星9回帰の天体暦を収録しました。全イベントのマスターは空です。テスト用の架空データは検査ファイル内に限定しています。外部資料と検証用の原本は同梱しません。
- [IMOの利用条件](https://www.imo.net/about/using-imo-data/)に従い、必要な数値を使う場合は表示箇所に版、加工の有無、Source: International Meteor Organization (IMO) – [www.imo.net](https://www.imo.net) を添えます。全件再配布や記事・図表の転載は行いません。[国立天文台](https://www.nao.ac.jp/terms/copyright.html)の第三者資料は原権利者の条件を確認します。[JPL](https://ssd.jpl.nasa.gov/faq.html)の暦は出典・取得日時・解・加工法を記録し、推定と実測を区別します。

## Ver.1.2 段階Bの確認方法（未公開）

- PRプレビューの「流星群を確認する」から、東京の通常年と2001年のしし座流星嵐を選ぶと120倍で再生します。「2001年の流星嵐（極大時刻を固定）」を選ぶと、大きく活動した時刻の空を保ちながら流星が現れます。固定中も再生速度は出現頻度に反映します。日時・地点を変更するか、別の確認条件を選ぶと固定が解除されます。通常の観測条件でも同じ流星群が現れます。再生中にだけ軌跡が現れ、一時停止で軌跡を消します。再開後はその時点の空から出現を抽選します。時刻変更・地点変更・バックグラウンド復帰では古い軌跡と待ち時間を破棄します。端末で動きを減らす設定が有効な場合は流星の軌跡を省きます。
- 11群について、太陽黄経（J2000）から年ごとの活動期間と極大を求めます。放射点の高さ、視野、薄明、月明かりで画面内の出現頻度を調整します。12月から翌年1月にまたがるしぶんぎ座も同じ計算です。2001年のしし座は、国立天文台の「1時間あたり1,000個超」の下限値を使い、日本のテレビ観測の範囲で鑑賞用の活動曲線に反映します。
- 出現はランダムで、平均頻度には再生倍率の平方根を掛けます。上限は平均毎秒1本に滑らかに近づき、画面には同時に最大3本の軌跡を描きます。流星の軌跡は約0.55〜1.12秒。明るい時に視野へ収まる軌跡を選び、長さや明暗は放射点からの離角、群ごとの速度、明るさの分布を参考に変えます。通常の流星群と流星嵐は、星空の中で見分けられるよう出現頻度を調整しています。しぶんぎ座と2001年のしし座では出典にある火球もまれに表現します。演出の係数はプレビューで調整します。
- 放射点ガイドは初期OFFです。視野に入った放射点を◇と「しし座流星群」のような流星群名で示します。切り替えには既存の `guide_toggle` を使います。流星の自動出現とプレビュー条件の選択に計測はありません。流星群と散在流星の計算・描画は同梱ファイルで完結します。
- マスターの検査は `node tools/verify_event_data.cjs`、配信用ファイルの生成は `node tools/build_meteor_catalog.cjs`、生成結果の照合は同じコマンドに `--check` を付けます。頻度・月光・薄明・放射点・時刻のテストは `node tools/verify_meteors.cjs` で実行できます。 [収録元と加工方法](docs/licenses/meteor-sources.md)

## Ver.1.2 段階Cの確認方法（未公開）

- 彗星は自由観測中も収録期間・光度・空の明るさなどの条件に応じて現れます。Draft PRの「彗星を確認する」では観測条件を直接開き、ハレー1986年は同じ瞬間のテカポと東京を比較できます。「天体名」で彗星名を切り替えます。2061年は予測、池谷・関のA核は光度不足で表示保留です。
- 6時間間隔の地心ICRFデータを三次元補間し、地点の視差を補正します。参考値は暦の全6時間区間の中点と各回帰の代表地点をJPLに照合し、最大差は補間0.002210°、地点0.006001°。独立天体暦との比較は未実施です。
- 推薦用の候補は地点・現地日時・方位と仰角に加え、太陽離角、薄明、月光、光度を評価します。推薦UIとイベント一覧は段階Dで扱います。
- `node tools/verify_comets.cjs` で9回帰の検査を再現できます。`node tools/build_comet_catalog.cjs` でJPL由来の配布用天体暦を再生成します。 [JPLと描画の出典](docs/licenses/comet-sources.md) · [COBS加工データの利用条件](docs/licenses/comet-photometry-cobs.md)

## V4で追加した太陽・月・惑星

**採用したライブラリ**は、V3で同梱していた Astronomy Engine 2.1.19（MIT）です。このライブラリは同じ観測地点・時刻・座標系で恒星と太陽系天体を扱え、HTMLから直接開けるJavaScript版を持っています。太陽と惑星は光が届く時間と光行差を考慮した位置を使用します。月は地球上の観測地点による視差を含む方向を使用します。 [Astronomy Engine 2.1.19](https://github.com/cosinekitty/astronomy/tree/v2.1.19)

- **太陽と薄明**。太陽の中心の高度0°・−6°・−12°・−18°を、昼、市民薄明、航海薄明、天文薄明、夜の目安にしています。高度の変化に合わせて空の色を滑らかに混ぜます。暖色の強さは見ている空と太陽の方角の差で変わり、太陽と反対側は青い色合いを保ちます。昼は恒星・星座線・星座名を隠し、日没後は明るい恒星が先に現れます。 [米国海軍天文台の薄明の定義](https://aa.usno.navy.mil/faq/RST_defs)
- **月**。月から見た太陽と観測者の向きで明るい面積を求め、画面上で太陽に向いた側を描きます。昼は高度、照らされた割合、太陽からの角距離で見え方を調整します。
- **惑星**。水星・金星・火星・木星・土星の視等級を光点の大きさと明るさに反映します。高い空で太陽から十分に離れた明るい金星は、昼でも見える場合があります。
- **描画負荷**。天体位置は恒星と同じくシミュレーション時刻30秒ごとの計算結果を使います。晴天の色は低解像度の画像に計算して滑らかに拡大し、深夜に仰角が一定なら再利用します。昼は恒星と星座線の描画計算を省きます。

日出・日入と月の出入りは、このアプリでは**天体の中心と幾何学的な地平線が基準**です。暦の出入りは一般に天体の上端と大気屈折を含むため、同じ時刻にはなりません。太陽と月の角半径は観測者からの距離と天体半径から求めます。晴天の色、光の広がり、どの天体まで肉眼で見えるかは簡易表現です。 [米国海軍天文台の日出・日入の定義](https://aa.usno.navy.mil/faq/RST_defs)

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `docs/index.html` | ブラウザで開くページ |
| `docs/assets/style.css` | PC・スマートフォン・タブレット向けレイアウト |
| `docs/assets/solar-system.js` | 太陽・月・惑星の位置、視等級、月相と明るい側 |
| `docs/assets/atmosphere.js` | 昼夜・薄明の空の色、天体やガイドの見え方 |
| `docs/assets/app.js` | Canvasの描画、操作と許可された操作イベント |
| `docs/assets/analytics.js` | 同意UI、Googleタグの条件付き読み込み、撤回、送信項目の制限 |
| `docs/assets/favicon.svg`、`favicon.png` | サイトの星のアイコンと互換用画像 |
| `docs/privacy.html` | 日本語のプライバシーポリシー |
| `docs/assets/sky.js` | 恒星の位置・明るさの計算 |
| `docs/assets/observation.js` | 時刻変換、日時の範囲、地点IDの保存 |
| `docs/assets/locations.js`、`docs/assets/ja.js` | 地点マスター、地域と地点・動的UIの日本語辞書 |
| `docs/about/index.html`、`docs/sitemap.xml` | 静的な紹介ページと検索用サイトマップ |
| `docs/assets/ogp.jpg` | 実際の恒星位置と星座線から生成した共有画像 |
| `docs/assets/view.js` | 画面への投影、視点の移動、地平線と星座線の切り取り |
| `docs/assets/sky-frames.js` | 天体位置の再利用と描画時刻の補間 |
| `docs/assets/guides.js` | 星座線の変換と名前の配置 |
| `docs/assets/hyg-v4.1-stars.js` | 恒星のデータ |
| `docs/assets/guide-data.js` | 星座線と日本語名のデータ |
| `docs/assets/astronomy-engine-2.1.19.min.js` | 天体計算ライブラリ |
| `docs/licenses/` | データとライブラリのライセンス |
| `tools/` | 自動テストとデータ抽出スクリプト |

公開ファイルは `docs` にまとめています。アプリは相対パスで同梱ファイルを読み込むため、GitHub Pagesの `/hoshizora/` でもファイルの直接起動でも開けます。天体計算にサーバーや外部APIは不要です。本番でアクセス解析に同意して選択を保存できた場合のみ、Googleタグを読み込みます。

## Ver.1.1のテスト

- `node tools/verify_app.cjs` はページを開いた日での初期化・リセット、地点の現地時刻での日付またぎ、現在時刻への復帰、無効入力、9イベントの重複防止と既存の描画・操作を検証します。
- `node tools/verify_analytics.cjs` は同意前と拒否時のタグ要求0件、同意後の正規URL遷移、任意の値と重複UTMの除外、安全に準備できないときの停止、再訪・別タブ、撤回とCookie削除を検証します。
- `node tools/verify_security.cjs` はCSP、Referrer Policy、通常のフォーム送信が存在しないこと、DOM書き込み、ファビコン、同梱ライブラリのハッシュを検証します。
- `tools/verify_analytics_browser.cjs` はブラウザでの任意テストです。全URLをテストで捕捉して応答し、本番へ送信しません。小型端末を想定した縦・横画面、CSPの遮断、直接起動、ファビコン、ページ移動、Googleタグの代役によるネットワーク通信を調べます。Chromiumで試すには `npm install --prefix /tmp/hoshizora-browser playwright-core@1.58.2` を実行し、`NODE_PATH=/tmp/hoshizora-browser/node_modules CHROMIUM_PATH=/path/to/chromium node tools/verify_analytics_browser.cjs` を実行します。Firefoxでは同じPlaywrightを使ってFirefoxをインストールし、`HOSHIZORA_BROWSER=firefox` を指定します。
- `node tools/verify_world.cjs` は23地点・8地域、全地点の現地日付の境界、夏時間、歴史的時差、両極点の経線とカメラ方向を検証します。
- `python3 tools/verify_release.py` はTOP・紹介ページのメタ情報とリンク、厳格なCSP、サイトマップ、OGPの画像寸法・容量を検証します。Pillowが必要です。取得時の資料があれば `--source-dir` で地点データと突合できます。Schema.orgの公式JSON-LD語彙とextructを用意すると `--schema-vocabulary` でMicrodataを抽出して検証できます。
- 公開後に、本番GA4、Googleタグ、HTTP Observatory、検索サービスでの構造化データ、公開URLのHTTP 200を確認します。iPhone 12とiPad miniは同じWi-Fi・那覇21時・全ガイドONの条件で、初期1秒の目標、120倍の1分再生・ドラッグ・没入と10分連続再生を確認します。

## テスト結果

Node.jsの操作・解析・セキュリティ・視点・大気描画テストと、Pythonの独立した天体計算との比較は通過しました。FirefoxでPC、320×420の縦画面、568×320の横画面、タブレット相当の表示、CSP、ファビコン、HTMLの直接起動と模擬計測を検証しました。小型iPhoneのアドレスバーやセーフエリアは実機での確認が必要です。

### 天体の位置と月相

JPL DE440sをAstropy 8.0.3・Skyfield 1.55から読み、国内5地点・テカポ・両極点の42条件の7天体を照合しました。位置は大気屈折を含めず、空の上で2方向がどれだけ離れているかで比較しています。条件には1900年と2100年の端近くも含まれます。この範囲の端では地球の自転や極運動に推定値を使う場合があります。 [JPLの惑星暦](https://ssd.jpl.nasa.gov/planets/eph_export.html) · [Astropyの太陽系暦](https://docs.astropy.org/en/stable/coordinates/solarsystem.html)

| 天体 | 方向の最大差 | 明るさの最大差 |
| --- | ---: | ---: |
| 太陽 | 0.003148° | — |
| 月 | 0.022144° | — |
| 水星 | 0.003813° | 0.184等級 |
| 金星 | 0.004983° | 0.064等級 |
| 火星 | 0.003599° | 0.067等級 |
| 木星 | 0.003545° | 0.018等級 |
| 土星 | 0.004693° | 0.157等級 |

- **四季の太陽**。那覇と札幌で春分・夏至・秋分・冬至の日を比べ、日の出・南中・日の入りの順序、方角、南中高度を確認しました。太陽の中心で測った時刻は最大0.19秒差です。那覇の夏至と冬至の南中高度は約87.23°と40.35°、札幌では約70.37°と23.50°でした。
- **月相**。2026年11月の新月・上弦・満月・下弦の時刻は最大37.49秒差でした。画面に使う明るい面積の割合は最大0.0027ポイント差で、明るい側の向きは新月・満月付近を除く比較で最大0.010529°差でした。
- **恒星の再検証**。初回から使っているカタログと天体計算を再検証し、Astropyとの最大差は那覇4時刻で0.000644°、国内5地点、ロンドン、テカポ、両極点を含む18条件で0.003759°でした。テカポでは現地日付が切り替わる直前と直後を含め、両極点の独立比較は0.000580°以下でした。両極点で夏至と冬至の太陽高度を5時刻ずつ調べ、白夜・極夜の季節が逆になることを確認しました。
- **描画補間**。日付をまたぐ前後を含め、再生中に描画する太陽系天体の方向は直接計算と最大0.00001156°差でした。

### 描画と操作

朝と夕方の太陽の動き、東西南北の暖色、薄明の境界で急に色が変わらないこと、等級に応じた恒星の出現順、月の出入りと昼の月、惑星の光点、天体名の切り替え、没入モード、V3の視点操作・再生・日時指定を自動テストで確認しました。

120倍速で60 Hz相当の描画要求を2秒分与えたところ、PC想定では120回、スマートフォン幅390×844の想定では夜・薄明・昼の各ケースで60回描画しました。描画頻度の上限と補間間隔はVer.1.0.1と同じです。節電状態や他のアプリの影響がある実機でのフレームレートは、この計測に含まれません。

非圧縮の公開ファイルはVer.1.0.1の1,014,062 Bから1,113,328 B、初期HTMLとそこから参照する同梱ファイルは1,005,035 Bから1,020,235 Bになりました。OGP画像67,426 Bは初期描画で読み込みません。タッチ端末相当390×844のヘッドレスFirefoxで、那覇の21時・全ガイドONを3回ずつ交互に測定した参考値です。ページを開いてから最初にCanvasを描画するまでの中央値はVer.1.0.1の279 ms、Ver.1.1の270 msでした。120倍・3秒間の描画回数は中央値で毎秒約29.9回と29.6回でした。実機でのフレームレートは未測定です。PCとスマートフォンでの確認方法はこのREADMEの冒頭に記載しています。

### テストの再実行

展開したフォルダで次のコマンドを実行します。アプリを開くだけなら、テスト用のPythonパッケージと暦データは不要です。

```sh
node tools/verify_app.cjs
node tools/verify_world.cjs
python3 tools/verify_release.py
node tools/verify_analytics.cjs
node tools/verify_security.cjs
node tools/verify_view.cjs
node tools/verify_atmosphere.cjs
python3 tools/verify_sky.py /path/to/hygdata_v41.csv
python3 tools/verify_solar.py /path/to/de440s.bsp
```

Pythonの検証はAstropy 8.0.3とSkyfield 1.55を使います。AstropyとSkyfieldは検証時に使うだけで、アプリには同梱されません。JPLの暦データも別に取得して使います。 [JPL DE440sのファイル](https://ssd.jpl.nasa.gov/ftp/eph/planets/bsp/de440s.bsp) · [Skyfieldの公開ソース](https://github.com/skyfielders/python-skyfield)

データを再生成する場合は、下記の固定版ソースを取得し、`python3 tools/build_catalog.py hygdata_v41.csv docs/assets/hyg-v4.1-stars.js` と `python3 tools/build_guides.py hygdata_v41.csv index.json docs/assets/guide-data.js` を実行します。

## 出典とライセンス

- **観測地点**。GeoNames CC BY 4.0、国土地理院、那覇市、NSFの照合・加工は [観測地点の出典と利用条件](docs/licenses/observation-locations.md) に掲載しています。
- **OGP画像**。HYG v4.1（David Nash / Astronexus）と Stellarium Modern（Stellariumチーム）のCC BY-SA 4.0データを使い、東京の2026年1月15日21:00、方位161°・仰角45°の空を投影しました。画像もCC BY-SA 4.0です。Astropyによる独立投影との比較では、リゲル、アルニラム、ベテルギウス、シリウスの位置が0.1 px以内で一致しました。生成には `python3 tools/build_ogp.py` を使います。PillowとNoto Sans CJK JPは生成時のみ必要です。 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [Noto CJK](https://github.com/notofonts/noto-cjk)

- **HYG Database v4.1**（David Nash / Astronexus、CC BY-SA 4.0）。太陽を除く等級6.5以下の恒星を抽出し、必要な列の選択、角度の丸め、欠損距離の変換を加えました。等級6.5より暗い星座線の端点2個は、線を描くために別途同梱しています。 [元のCSV](https://raw.githubusercontent.com/astronexus/HYG-Database/c7f7f883fe678cc7680169a50ccd7dcc49b060ce/hyg/CURRENT/hygdata_v41.csv) · [データの説明](https://github.com/astronexus/HYG-Database/blob/c7f7f883fe678cc7680169a50ccd7dcc49b060ce/hyg/README.md)
- **Stellarium Modern sky culture**（Stellarium チーム、データは CC BY-SA 4.0）。88星座の識別子と695区間の星座線を抽出し、対応する恒星を HYG で引けるように加工しました。 [元の index.json](https://raw.githubusercontent.com/Stellarium/stellarium/8149c83cd436133d50b093721e875d8027da50ad/skycultures/modern/index.json) · [利用条件](https://github.com/Stellarium/stellarium/blob/8149c83cd436133d50b093721e875d8027da50ad/skycultures/modern/description.md#license)
- 88星座の日本語名は国立天文台の一覧を参照しています。主要恒星88個は HYG の固有名と対応する日本語表記を採用しています。 [星座名・星座略符一覧](https://www.nao.ac.jp/new-info/constellation.html) · [国立天文台暦計算室「おもな恒星」](https://eco.mtk.nao.ac.jp/koyomi/faq/stars.html)
- **Astronomy Engine 2.1.19**（Don Cross、MIT）。公式ブラウザ向けビルドをそのまま同梱しています。 [ライセンス](https://github.com/cosinekitty/astronomy/blob/v2.1.19/LICENSE)

## 今回の再現範囲

世界23地点の恒星・星座・地平線・太陽・月・肉眼で見える5惑星・流星群・彗星を、晴天の簡易表現で再現します。この版の対象外は、雲・地形・建物・光害・大気屈折、月面の模様や地球照、日食・月食、現在地取得、地球儀、翻訳、天文イベントへの移動、ジャイロ、環境音、観測条件の共有URL、画像保存・共有です。
