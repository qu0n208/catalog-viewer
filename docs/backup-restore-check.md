# バックアップ取得・復旧確認手順（ローカル参照構成）

[非機能・運用設計](design/operations.md) §4 の手順を、ローカル参照構成
（Docker Compose）で実際に取得→別環境（空のボリューム）へ復旧まで
通して確認するための手順です。性能測定はデプロイ先スペック依存のため
本手順の対象外とし、デプロイ時に実施します（運用設計 §1）。

## 前提

- 実行場所はホスト／WSL 側のターミナルです。devcontainer 内には
  `docker` がありません（理由は README の実行場所の表を参照）。
- `.env` が設定済みで、`docker compose up --build` により
  `curl http://127.0.0.1:3000/health` が
  `{"status":"ok","checks":{"database":"ok","storage":"ok"}}` を返すこと。
- 復旧確認の対象データがあること。ワイン産地サンプル投入済み
  （`samples/wine-regions/README.md`）に加え、画像参照の確認のため、
  管理画面で画像項目を持つレコードを1件作成し、画像を1枚アップロードして
  公開しておくこと。画像を用意できない場合は、その旨を実行記録に残すこと。
- 復旧ではボリュームを削除します。残したいローカルデータがある場合は
  先に退避してください。

## 1. バックアップ取得

リポジトリのルート（`compose.yaml` のある場所）で実行します。

```sh
mkdir -p backup-check
docker compose exec -T db pg_dump -U catalog -d catalog -Fc > backup-check/db.dump
docker compose cp storage:/data backup-check/storage-data
ls -lh backup-check/db.dump
```

- `db.dump` が0バイトでないこと、`backup-check/storage-data` 配下に
  ファイルがあることを確認します。
- `backup-check/` はリポジトリへコミットしません（`.gitignore` 対象外の
  場合は `git status` で混入していないか確認してください）。

## 2. 別環境（空のボリューム）への復旧

```sh
docker compose down -v
docker compose up -d db storage
docker compose ps
```

`db` と `storage` が `healthy` になるまで待ちます。次に復元します。

```sh
docker compose exec -T db pg_restore -U catalog -d catalog --no-owner < backup-check/db.dump
docker compose cp backup-check/storage-data/. storage:/data/
docker compose up -d
curl http://127.0.0.1:3000/health
```

- ヘルスチェックが `{"status":"ok",...}` を返すこと。
- `.env` の `POSTGRES_PASSWORD` と S3 キーは取得時と同じ値を使うこと
  （変えると DB・ストレージへ接続できません）。

## 3. 復旧後の確認

1. 閲覧一覧（http://127.0.0.1:5173/）で、取得前に公開していた
   レコード（サンプル投入時はワイン産地8件）が表示されること。
2. 詳細画面で項目値（特色・代表銘柄等）が取得前と一致すること。
3. 画像を持つレコードの詳細で画像が表示されること
   （画像を用意しなかった場合は未確認として記録）。
4. 管理画面で定義が取得前どおり表示されること。

## 4. 実行記録

実施したら、次をプルリクエストへ記録します。

| 項目 | 記録内容 |
|---|---|
| 実施日・環境 | 日付、OS／Docker の版 |
| 取得 | `db.dump` のサイズ、ストレージ複製の成否 |
| 復旧 | `pg_restore` の成否、ヘルスチェック結果 |
| 表示確認 | 一覧・詳細・画像・定義の確認結果 |
| つまずき | 手順どおりにいかなかった点と対処 |

## トラブルシューティング

| 症状 | 確認すること |
|---|---|
| `docker: command not found` | devcontainer 内で実行していないか。ホスト／WSL 側で実行する |
| `pg_restore` で既存オブジェクトのエラー | API を起動する前（空のDB）に復元しているか。`docker compose down -v` からやり直す |
| ヘルスチェックが `storage` で失敗 | `.env` の S3 キーが取得時と一致しているか |
| 画像が表示されない | `backup-check/storage-data` の複製・戻しが完了しているか、バケット名（`S3_BUCKET`）が取得時と一致しているか |
