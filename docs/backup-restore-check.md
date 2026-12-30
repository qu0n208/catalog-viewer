# バックアップ取得・復旧確認手順（ローカル参照構成）

[非機能・運用設計](design/operations.md) §4 の手順を、ローカル参照構成
（Docker Compose）で実際に取得→別環境（空のボリューム）へ復旧まで
通して確認するための手順です。性能測定はデプロイ先スペック依存のため
本手順の対象外とし、デプロイ時に実施します（運用設計 §1）。

## 手順の前提と完了条件

| 項目 | 内容 |
|---|---|
| 開始状態 | 通常利用と再起動後の永続化を確認済みで、対象データと画像レコードを用意し、残したいローカルデータを退避済みである |
| 前提 | ホスト／WSLでComposeを実行でき、取得時と同じ`.env`のパスワードとS3キーを使う |
| 実行場所 | ホスト／WSL側のターミナルとWindowsブラウザで実行する。devcontainer内では実行しない |
| 手順 | 本文1〜3節の順に、取得、空ボリュームへの復旧、表示確認を実施する |
| 期待結果 | healthがokになり、一覧・詳細・画像・定義が取得前と一致する |
| 停止条件 | 通常利用が成立していない、対象データがない、storageを空ボリュームで先に起動した、または取得物が空の場合は復旧へ進まない |
| 失敗時の戻し方 | 混ざった状態は直さず`docker compose down -v`で破棄し、無事なバックアップから2節をやり直す |

## 前提

本手順は、通常利用の通し確認（定義保存→レコード作成→公開→一覧・詳細表示）
と再起動後の永続化確認が成立した後に実施します。通常利用が成立していない
状態で、バックアップ復旧を実環境不具合の最初の発見手段にしません。
本手順は、文書だけで取得から復旧後の表示確認まで完了できることを
実証して初めて確認完了とし、食い違いは本書へ反映します。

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
docker compose stop storage
rm -rf backup-check/storage-data
docker compose cp storage:/data backup-check/storage-data
ls -lh backup-check/db.dump
```

- SeaweedFS の `/data` には master の状態（TopologyId を含む）・
  filer メタデータ・volume データが同居し、互いに整合が必要です。
  稼働中に複製すると不整合な組になるため、**storage を停止してから**
  複製します。複製後はこのまま §2 へ進みます（再開する場合は
  `docker compose start storage`）。
- `db.dump` が0バイトでないこと、`backup-check/storage-data` 配下に
  ファイルがあることを確認します。
- `backup-check/` は `.gitignore` 対象であり、リポジトリへ
  コミットしません。

## 2. 別環境（空のボリューム）への復旧

```sh
docker compose down -v
docker compose up --no-start db storage
docker compose cp backup-check/storage-data/. storage:/data/
docker compose up -d db
docker compose ps
```

`db` が `healthy` になるまで待ちます。次に復元して全体を起動します。

```sh
docker compose exec -T db pg_restore -U catalog -d catalog --no-owner < backup-check/db.dump
docker compose up -d
curl http://127.0.0.1:3000/health
```

- **storage は、バックアップを戻し終えるまで一度も起動しないこと。**
  空のボリュームで先に起動すると新しい TopologyId が生成・保存され、
  その上へ旧データを上書きすると新旧の状態が混ざって
  `Split-brain detected!` で起動に失敗します。
  `up --no-start` はコンテナとボリュームだけを作成し、起動しません。
  この状態で `docker compose cp` により空の `/data` へ戻します。

- ヘルスチェックが `{"status":"ok",...}` を返すこと。
- `.env` の `POSTGRES_PASSWORD` と S3 キーは取得時と同じ値を使うこと
  （変えると DB・ストレージへ接続できません）。

## 3. 復旧後の確認

1. 閲覧一覧（http://127.0.0.1:4173/）で、取得前に公開していた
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
| 未検証 | 区分、影響、確認方法、担当、確認すべきマイルストーン、止める作業 |

## トラブルシューティング

対処を試す前に、実行場所、ブランチとコミット、`docker compose ps` の
状態とPORTS、待ち受けポートの占有、`.env` の設定有無（実値は記録しない）、
対象サービスのログ、期待結果と実際の結果をまとめて確認してください。
仮説を順位付けし、変更は一度に一つだけ行います。復旧は、空のボリュームへ
戻す状態遷移と、データがある状態から取得する状態遷移の両方を確認します。

| 症状 | 確認すること |
|---|---|
| `docker: command not found` | devcontainer 内で実行していないか。ホスト／WSL 側で実行する |
| `pg_restore` で既存オブジェクトのエラー | API を起動する前（空のDB）に復元しているか。`docker compose down -v` からやり直す |
| ヘルスチェックが `storage` で失敗 | `.env` の S3 キーが取得時と一致しているか |
| storage が `Split-brain detected!` で終了する | 空ボリュームで storage を先に起動していないか。混ざった状態は直さず、`docker compose down -v` から §2 をやり直す（バックアップ自体は無事） |
| 画像が表示されない | `backup-check/storage-data` の複製・戻しが完了しているか、バケット名（`S3_BUCKET`）が取得時と一致しているか |
