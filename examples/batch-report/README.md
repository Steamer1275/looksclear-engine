# Sequential batch report

Call `writeBatchReport(urls, outputPrefix, delayMs)` to scan sequentially with a delay and write Markdown and CSV reports containing scores, top issues, and needs-review counts. `ScanBlockedError` is recorded as a blocked row so one site's policy does not stop the batch. Only scan sites you are authorized to scan.

The file imports from `../../src` so it typechecks against this repository's source. In your own project, change the import to `@looksclear/engine`.
