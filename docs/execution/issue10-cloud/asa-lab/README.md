# A01 — ограниченный набор для передачи

Главный документ: [a01-source-map.md](a01-source-map.md). Машинная карта: [a01-source-map.json](a01-source-map.json).

[provenance.json](provenance.json) фиксирует происхождение и hashes, [source-verification.json](source-verification.json) — фактические read-only проверки, [asa-lab-status.json](asa-lab-status.json) — свежий статус GitHub.

`verify_a01_recovery.py` только читает предоставленные private inputs и Git blobs; для повторения нужны те же локальные пакеты и исходники. Он не загружает материалы, не меняет репозитории и не запускает host/native tests.

Публикационный allowlist — только файлы TRANSFER_MANIFEST.json и сам manifest. Исходные ZIP/TXT, полный v3, восстановленный исторический A01 и локальные исходники вне этого каталога не входят в передачу.

Документальный A01 подготовлен вне Lab. Canonical admission, host integration, final Lab CI и owner acceptance не заявлены.
