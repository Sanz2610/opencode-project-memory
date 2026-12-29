# Bộ nhớ tự động trên OpenCode V2

Mở đúng thư mục dự án và nói chuyện bình thường. Mỗi thư mục, kể cả worktree, có kho riêng. Khi mở thư mục cha chứa nhiều dự án, plugin chỉ biết kho của thư mục cha. Hãy mở riêng từng dự án để tách dữ liệu.

| Khi ông nói hoặc làm | Plugin hỗ trợ thế nào |
|---|---|
| “Sửa phần SQLite giúp tui” | Tìm theo từ khóa, chọn tối đa hai ghi chú liên quan. |
| “Từ nay project này dùng pnpm nha” | Nhắc model hiện tại dùng `memo-save` khi đây là yêu cầu lưu quy tắc rõ ràng. Kiểm tra phản hồi có ID nếu cần xác nhận đã lưu. |
| Công cụ báo file đã thêm hoặc sửa qua `result.metadata.files` | Tạo nháp riêng cho phiên, gồm thời gian và tối đa bốn đường dẫn tương đối đã lọc. Bỏ qua file đã xóa hoặc thiếu thông tin xác nhận. |
| “Làm tiếp hôm qua đi” | Tự nạp điểm dừng thủ công tối đa 30 ngày tuổi và nháp cùng phiên còn file tồn tại. Nếu thiếu nháp này, dùng nháp mới nhất của thư mục. Có nhiều phiên thì đánh dấu để model kiểm tra lại. Điểm dừng cũ vẫn có thể đọc qua `/recall`. |
| “Đừng lưu lần này” | Bỏ qua các hook bộ nhớ của lượt đó khi nhận diện được cụm yêu cầu. Câu này không tắt lịch sử OpenCode, Context Mode hay tool do model tự gọi. |

## Giới hạn

- Chỉ làm việc với phiên chính có thư mục đã xác minh. Không tự dò dự án con, quét lịch sử hoặc gọi API model riêng. Không ghi prompt, câu trả lời, nội dung file hay output của tool vào nháp. Tên file vẫn có thể tiết lộ thông tin; bộ lọc chỉ chặn một số mẫu.
- Hook `prompt` giữ ID tin nhắn và dấu băm trong RAM; `context` đối chiếu ID của tin nhắn người dùng, chỉ dựa vào dấu băm khi thiếu ID. Dữ liệu lịch sử được đánh dấu là chưa xác minh. Mỗi request có tối đa một khối, giới hạn 800 ký tự JSON trước khi escape, cộng nhãn hướng dẫn. Có thể được gửi lại trong các bước tiếp theo cùng lượt. Đây là dữ liệu gửi tới model, có tính token. Không sửa nội dung chat lưu trên đĩa.
- Việc chọn ghi chú và nhận diện yêu cầu dựa vào từ khóa. Không cần lệnh cho các tình huống thông thường. Dùng `/remember`, `/checkpoint`, `/recall`, `/memo-review` khi cần chắc chắn hoặc xem lại. Checkpoint thủ công lưu được mục tiêu, lý do và bước tiếp theo; nháp chỉ có dấu vết sửa file. Sửa bằng terminal, công cụ ngoài hoặc một số đuôi file bị bỏ qua. Không tự biến nội dung AI sinh ra thành quy tắc.
- `execute.after` ghi nháp ngay sau thao tác sửa thành công. Việc này vẫn có thể xảy ra khi sau đó cả phiên bị hủy. Không có ghi chú nào được coi là bằng chứng công việc đã xong.

## Dọn và tắt

- `%LOCALAPPDATA%\OpenCodeMemoryAuto\` lưu nháp JSON dạng rõ. Một file cho mỗi cặp thư mục/phiên. Sau **14 ngày kể từ lần sửa được ghi nhận**, nháp không được truy xuất. Plugin dọn các nháp quá hạn của chính nó trên máy vào lượt hoạt động phù hợp, thông thường tối đa một lần/ngày trong mỗi lần nạp module. Không có cron, không dọn khi máy tắt. File lạ, liên kết hoặc JSON lỗi được bỏ qua. Không đụng kho Markdown `%LOCALAPPDATA%\OpenCodeNotes`, source, Git, lịch sử chat hay chỉ mục Context Mode.
- Tạo file trống `memo.off` để tắt hook hoặc `memo.readonly` để chỉ đọc trong `%USERPROFILE%\.config\opencode\` (toàn cục) hoặc trong thư mục kho Markdown mà `/memo-review cho xem đường dẫn kho` hiển thị (riêng dự án). Xóa file cờ để bật lại. Cờ điều khiển plugin; các lệnh thủ công và skill độc lập vẫn dùng được. Việc tắt không xóa dữ liệu. Không đưa các cờ này vào repo.
- Bản cài: `%USERPROFILE%\.config\opencode\plugins\project-memory\`. Muốn gỡ tự động hóa, di chuyển thư mục này ra ngoài `plugins`. Ba skill và bốn lệnh vẫn hoạt động. Muốn cài lại, chép cả `skills`, `commands`, `plugins` từ bộ này vào các thư mục tương ứng dưới `.config\opencode`, kiểm tra tên trùng trước. Không cần cài package npm.

## Kiểm chứng

Chạy `node auto-test.mjs` trong thư mục này, hoặc `node auto-test.mjs "$HOME\.config\opencode"` trong PowerShell để thử bản cài bằng hook giả lập và kho tạm. Các test khác ở [README](README.md). Trạng thái plugin đang hoạt động không đảm bảo model luôn làm theo lời nhắc. Hiệu quả cần được kiểm tra thêm trên những phiên sử dụng thực tế.

Tham khảo: [OpenCode V2 server hooks](https://opencode.ai/docs/build/plugins/server/#hooks), [cài plugin](https://opencode.ai/docs/plugins/).
