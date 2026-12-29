# OpenCode Project Memory

Project memory for **OpenCode V2 on Windows**. Local Markdown notes, automatic recall, temporary edit history and four optional commands. No extra model, npm install or database. Context Mode is optional. Requires Node.js 22+ and PowerShell. Tested locally with OpenCode 2.7.0 and Node.js 24.

## Cài bằng agent / Install with an agent

> Cài OpenCode Project Memory từ https://github.com/Sanz2610/opencode-project-memory cho tài khoản Windows hiện tại. Làm theo README và kiểm tra sau khi cài. Giữ nguyên cấu hình và ghi chú hiện có.

**Agent instructions:** Clone this repository into a separate directory, outside the OpenCode config and the user's project. Inspect `install.cjs` and the plugin before executing. On Windows, verify `node --version` (22+), then run these commands from the clone, as the current user. Stop on errors. No admin permissions needed.

```powershell
node release-test.cjs
node install.cjs
node install.cjs check
node auto-test.mjs "$HOME\.config\opencode"
```

Verify `local-project-memory` is active in OpenCode and the four commands below are registered when the host exposes those checks. Otherwise report that only local checks ran. OpenCode reloads plugins on save; `/reload` is available if needed. Do not overwrite conflicting files, change providers or install Context Mode. The installer targets the standard `%USERPROFILE%\.config\opencode` layout. For a custom config directory, stop and review paths first.

**Cập nhật:** lấy mã mới, kiểm tra thay đổi rồi chạy `node install.cjs update` khi đồng ý thay thế các file trùng tên. Trình cài sao lưu các file bị thay thế vào `memory-backups` trong thư mục cấu hình. `node install.cjs uninstall` gỡ các file khớp bản phát hành, giữ nguyên kho dữ liệu. Gỡ bằng đúng phiên bản đã cài. Không tự khôi phục file trùng tên từ bản sao lưu.

## Sử dụng

Mở đúng thư mục dự án rồi làm việc bình thường. Khi nói “làm tiếp hôm qua”, plugin có thể nạp điểm dừng gần đây và tên file đã sửa. Khi nói “từ nay dùng pnpm”, model được nhắc lưu quy ước qua skill. Kiểm tra ID ghi chú nếu cần chắc chắn. [Cách hoạt động, quyền riêng tư và cách tắt](AUTOMATION.md).

**Cài trên máy khác không tự đồng bộ ký ức.** Repo chỉ phân phối chương trình. Ghi chú vẫn ở máy tạo ra chúng. Dữ liệu được chọn để đưa vào ngữ cảnh có thể được gửi cho nhà cung cấp model và tiêu tốn token.

| Khi nào | Ví dụ | Kết quả |
|---|---|---|
| Chốt một quyết định | `/remember Dự án này dùng pnpm vì CI kiểm tra pnpm-lock.yaml.` | Lưu một ghi chú nếu chưa trùng. |
| Muốn AI đề xuất bài học | `/remember` | Xem tối đa 3 đề xuất, chọn rồi mới ghi. |
| Chuẩn bị nghỉ | `/checkpoint` | Thay điểm dừng bằng mục tiêu, việc đã kiểm chứng, phần còn vướng và bước tiếp. |
| Quay lại | `/recall` | Ưu tiên điểm dừng, tối đa 3 ghi chú. |
| Tìm theo chủ đề | `/recall pnpm CI` | Tìm theo từ trong ID, loại và nội dung. Chấp nhận tiếng Việt không dấu. |
| Đọc tiếp | `/recall pnpm CI trang 2` | Tối đa 3 bản đầy đủ và 5 đoạn xem trước, mỗi đoạn tối đa 64 ký tự quanh từ khớp đầu tiên trong nội dung. |
| Kiểm tra hết kết quả | `/recall rà hết các trang khớp từ khóa pnpm` | Chế độ `scan` đọc 8 bản mỗi lượt, bỏ phần xem trước và mã phiên bản. Để xem toàn kho đang dùng, yêu cầu rà hết không kèm từ khóa. |
| Xem danh sách | `/memo-review` | Tối đa 8 mục mỗi trang. Dùng `/memo-review trang 2` để xem tiếp. |
| Kiểm tra chi tiết | `/memo-review xem ghi chú build-ci` | Đọc đúng ID. Thay `build-ci` bằng ID thực tế. |
| Dọn hoặc khôi phục | `/memo-review lưu trữ build-ci` hoặc `/memo-review khôi phục build-ci` | Chuyển vào hoặc ra khỏi kho lưu trữ. |
| Xem nơi lưu | `/memo-review cho xem đường dẫn kho` | Hiện thư mục dự án và nơi lưu Markdown. |

**Ví dụ dùng từ thư mục cha:** `/checkpoint cho thư mục demo-app`, sau đó `/recall cho thư mục demo-app`. Nếu mở `demo-app` trực tiếp, dùng `/recall`. Nếu đổi tên, di chuyển dự án hoặc mở từ thư mục con khác, kho có thể khác. Các nhánh Git trong cùng thư mục dùng chung kho; cần kiểm tra lại trạng thái code khi chuyển nhánh.

## Giới hạn và quyền riêng tư

- Plugin có thể nạp ghi chú và tự ghi nháp tạm. Skill thủ công dùng `ctx_execute` để lọc tại máy, `ctx_resume` và `ctx_search` trong phiên khi thiếu ngữ cảnh. Không quét toàn bộ lịch sử hay chạy agent nền.
- Mỗi thư mục có tối đa 40 ghi chú đang dùng, gồm 1 điểm dừng. Nội dung mỗi mục là một dòng tối đa 420 đơn vị UTF-16. Tìm theo ID, loại và nội dung; ưu tiên ID trùng toàn bộ truy vấn, rồi số từ khớp và ngày. Phân biệt C, C++ và C#. Nếu không có từ nào khớp, thử tiền tố chữ cái sau khi bỏ dấu (từ 4 chữ trở lên, ví dụ `deploy` → `deployment`). `prefixOnly` báo kết quả gần đúng. Từ đồng nghĩa vẫn có thể bị sót. Khi thay đổi kho giữa các trang, nên tìm lại từ trang 1.
- File Markdown dạng văn bản rõ tại `%LOCALAPPDATA%\OpenCodeNotes\<mã-thư-mục>\`. Tên thư mục lấy từ đường dẫn đã chuẩn hóa. Không có đồng bộ hay mã hóa riêng. Phân tách theo thư mục để tránh nhầm dự án; các tiến trình có cùng quyền Windows vẫn có thể đọc file.
- **Đừng nhập secret, dữ liệu cá nhân hoặc log nhạy cảm vào lệnh.** Bộ lọc chỉ phát hiện một số mẫu. Lệnh, nội dung gửi cho model và kết quả công cụ có thể nằm trong lịch sử OpenCode, Context Mode hoặc được xử lý bởi nhà cung cấp model. Các bước xin duyệt là hướng dẫn cho agent; đây không phải cơ chế phân quyền của hệ điều hành.
- Ghi đè thay nội dung cũ, không kèm lịch sử phiên bản. Lưu trữ chuyển file vào `archive/`, vẫn có thể khôi phục. Muốn xóa hẳn bản ghi Markdown, kiểm tra đường dẫn qua `/memo-review` rồi xóa đúng file; lịch sử trò chuyện và chỉ mục Context Mode độc lập.

## Kiểm tra và quản lý

- `skipped` đếm ghi chú không đọc được, bao gồm file bị bộ lọc mới chặn. Dùng `/memo-review` để xem mục lỗi theo trang. Có thể yêu cầu cách ly theo ID sau khi duyệt: file được chuyển nguyên trạng vào `archive/`, cần sửa tại máy trước khi khôi phục. Mục `manual` cần kiểm tra trực tiếp. Không dán nội dung nhạy cảm vào chat.
- Nếu ghi bị gián đoạn, lần ghi sau có thể tự thu hồi khóa khi xác minh PID đã dừng. Với khóa không rõ chủ, dùng `/memo-review cho xem đường dẫn kho`, dừng các phiên đang ghi và kiểm tra thư mục `.writing` trong kho đó. Chỉ khi chắc chắn không còn tiến trình ghi mới đổi tên thư mục khóa cũ để giữ bản dự phòng. Không xóa kho.
- `node .\benchmark.cjs` đo số lượt truy xuất và kích thước JSON (đơn vị UTF-16) trên 40 ghi chú giả lập. Kết quả không đo token hay chi phí API thực tế.
- `node .\race.cjs` thử hai tiến trình cùng cập nhật một phiên bản sau khi có khóa bị bỏ lại, trong kho tạm.

Khi thiếu `ctx_execute`, các skill dùng PowerShell và Node.js qua `memo-recall/cli.cjs`, cần quyền chạy shell. Hai cách dùng chung kho Markdown. Nếu không có Context Mode, phần khôi phục và tìm chi tiết phiên bằng `ctx_resume` và `ctx_search` sẽ bị bỏ qua. Chạy `node .\test.cjs` để kiểm thử trên kho tạm. Vị trí cài đặt:

- `%USERPROFILE%\.config\opencode\skills\` — `memo-recall`, `memo-save`, `memo-review`. Cả ba dùng `memo-recall\notes.cjs`.
- `%USERPROFILE%\.config\opencode\commands\` — `recall.md`, `remember.md`, `checkpoint.md`, `memo-review.md`.

Gỡ plugin trước khi gỡ skill vì plugin dùng `memo-recall/notes.cjs`. Gỡ skill không xóa kho dữ liệu. OpenCode tự nạp thay đổi; có thể dùng `/reload` nếu cần.
