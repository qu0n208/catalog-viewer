# 参照構成スモーク確認手順

Docker Compose参照構成（web / api / db / storage）が実際に起動し、
定義保存→レコード作成→公開→閲覧まで通ることを確認する手順です。
実施結果は、対応するプルリクエスト本文の検証欄に記録します。

## 前提

- Docker Composeが使える環境
- リポジトリのルートで作業する

## 手順

1. `.env.example` を `.env` にコピーし、プレースホルダをすべて置き換える。
   ローカル確認では `DEV_ADMIN_ENABLED=true` にする（本番では必ず `false`）。
2. 起動する。

   ```sh
   docker compose up --build
   ```

3. 別ターミナルでヘルスチェックを確認する。`200` と
   `"status":"ok"` が返ること。

   ```sh
   curl -i http://127.0.0.1:3000/health
   ```

4. ブラウザで `http://127.0.0.1:5173/admin/definition` を開き、
   親タイプに必須の文字列項目を1つ作って定義を保存する。
5. `http://127.0.0.1:5173/admin/records` でレコードを作成し、公開する。
6. `http://127.0.0.1:5173/` に公開レコードが表示され、詳細へ遷移できること。
   詳細URLのHTMLに本文と `<title>` が含まれること（SSR）。

   ```sh
   curl -s http://127.0.0.1:5173/ | grep -o '<title>[^<]*</title>'
   ```

7. 非公開に戻すと、詳細URLが `404` になること。

   ```sh
   curl -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5173/records/<id>
   ```

8. 終了する。

   ```sh
   docker compose down
   ```

   データも消す場合は `docker compose down -v`。

## 記録欄（プルリクエスト本文へ転記）

- 実施環境（OS / Dockerバージョン）:
- health 200:
- 定義保存→作成→公開→一覧・詳細表示:
- SSR HTMLのtitle・本文:
- 非公開詳細の404:
- 気づいた問題:
