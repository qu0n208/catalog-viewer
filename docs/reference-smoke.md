# 参照構成スモーク確認手順

Docker Compose参照構成（web / api / db / storage）が実際に起動し、
定義保存→レコード作成→公開→閲覧まで通ることを確認する手順です。
実施結果は、対応するプルリクエスト本文の検証欄に記録します。

## 前提

- 実行場所は**ホスト／WSL側のターミナル**です。開発コンテナー内には
  `docker` も `curl` も入っていないため、コンテナー内では実行できません
  （`docker: command not found` になります）。
- Docker Composeが使えること。WSLで使えない場合は、Docker Desktopの
  WSL integrationがそのディストリビューションで有効か確認してください。
- PostgreSQLやS3互換ストレージをローカルへ別途インストールする必要は
  ありません。`compose.yaml` が公式イメージを引いて、db・storage
  コンテナーとして起動します。
- リポジトリのルートで作業します。対象ブランチをチェックアウトして
  おいてください。

## 手順

1. `.env` を用意します。`.env` はコミットしません。

   ```sh
   cp .env.example .env
   ```

   `.env` で次を設定します。未設定のまま起動すると
   `required variable POSTGRES_PASSWORD ... set POSTGRES_PASSWORD in .env`
   のようなエラーで、コンテナー起動前に止まります。

   | 変数 | 設定内容 |
   |---|---|
   | `POSTGRES_PASSWORD` | 必須。dbコンテナーの初期パスワード。ローカル確認用に任意の文字列でよい |
   | `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | 必須。ローカル確認用に任意の文字列でよい |
   | `DEV_ADMIN_ENABLED` | `true` にする（管理画面の操作に必要。本番・公開環境では必ず `false`） |

2. 起動します。初回はイメージ取得とビルドに時間がかかります。
   ログに `api listening` と `web listening` が出て、db・storage・apiが
   Healthyになれば起動完了です。このターミナルはログ表示のままにします。

   ```sh
   docker compose up --build
   ```

3. 別ターミナル（ホスト／WSL側）でヘルスチェックを確認します。
   `200` と、`status`・各チェックが `ok` のJSONが返れば成功です。

   ```sh
   curl -i http://127.0.0.1:3000/health
   # {"status":"ok","checks":{"database":"ok","storage":"ok"}}
   ```

   `Failed to connect` の場合は、まだ起動途中か、手順2のターミナルで
   エラーが出ていないかを確認してください。

4. ブラウザで `http://127.0.0.1:5173/admin/definition` を開き、
   親タイプに必須の文字列項目を1つ作って定義を保存します。
5. `http://127.0.0.1:5173/admin/records` でレコードを作成し、公開します。
6. `http://127.0.0.1:5173/` に公開レコードが表示され、詳細へ遷移できること。
   詳細URLのHTMLに本文と `<title>` が含まれること（SSR）。

   ```sh
   curl -s http://127.0.0.1:5173/ | grep -o '<title>[^<]*</title>'
   ```

7. 非公開に戻すと、詳細URLが `404` になること。

   ```sh
   curl -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5173/records/<id>
   ```

8. 終了します（手順2のターミナルで Ctrl+C の後、または別ターミナルで実行）。

   ```sh
   docker compose down
   ```

   DB・ストレージのデータも消す場合だけ `docker compose down -v` を
   使ってください。ボリュームごと削除され、保存した定義・レコードは
   戻りません。

## つまずいた場合

| 症状 | 原因と対処 |
|---|---|
| `docker: command not found` / `curl: command not found` | 開発コンテナー内で実行しています。ホスト／WSL側のターミナルで実行してください |
| `required variable ... set ... in .env` | `.env` がない、または必須変数が未設定です。手順1を確認してください |
| `Failed to connect to 127.0.0.1 port 3000` | 未起動・起動途中・起動失敗です。手順2のログで Healthy と `api listening` を確認してください |
| db・storageが `Operation not permitted` で落ちる | 権限設定（capability）の問題です。`compose.yaml` を自己流に変えず、対象ブランチの最新を取得して再実行してください。前回の失敗で作られた空のボリュームが残る場合は `docker compose down -v` の後に再実行します |
| pushがsecretlintで止まる（接続文字列の検知） | パスワードを含む接続文字列の直書きが原因です。ダミーでも検知されます。ユーザー・パスワード・DB名を個別の環境変数に分けて実行時に組み立ててください。検知自体を無効化しないでください |

## 記録欄（プルリクエスト本文へ転記）

- 実施環境（OS / Dockerバージョン）:
- health 200:
- 定義保存→作成→公開→一覧・詳細表示:
- SSR HTMLのtitle・本文:
- 非公開詳細の404:
- 気づいた問題:
