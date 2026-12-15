<div align="center">
  <img src="https://raw.githubusercontent.com/hungson1002/ReelPane/main/media/icon-128.png" alt="ReelPane" width="72">
  <h1>ReelPane</h1>
  <p><strong>Trình phát video tối giản có đầy đủ âm thanh ngay trong VS Code và các trình soạn thảo tương thích.</strong></p>
  <p>Xem video, tua từng khung hình, kiểm tra khung an toàn 9:16, lặp đoạn A–B và chụp ảnh PNG gốc mà không cần rời khỏi workspace.</p>
  <p>
    <a href="https://github.com/hungson1002/ReelPane/releases">Releases</a> ·
    <a href="https://github.com/hungson1002/ReelPane/issues">Issues</a> ·
    <a href="README.md">English</a>
  </p>
</div>

<p align="center">
  <img src="https://raw.githubusercontent.com/hungson1002/ReelPane/main/docs/assets/reelpane-hero.png" alt="Giao diện ReelPane trong trình soạn thảo" width="720">
</p>

## Tổng quan

Các trình soạn thảo nền Electron như VS Code thường thiếu codec AAC/HEVC bản quyền khiến nhiều tệp `.mp4`, `.mov`, `.mkv` bị mất tiếng khi mở trực tiếp. **ReelPane** xử lý vấn đề này bằng máy chủ HTTP Range nội bộ (`127.0.0.1`), tự động giữ nguyên luồng hình gốc (`-c:v copy`) và chỉ remux âm thanh sang MP3 192 kbps ngay khi cần.

## Tính năng chính

- **Phát có tiếng ổn định** — tự nhận diện qua `ffprobe` và remux âm thanh `AAC / AC3 / FLAC` hoặc định dạng `MOV / MKV / AVI` sang MP3 mà không giảm chất lượng video.
- **Stream HTTP 206 Partial Content** — tua tức thì trên video dung lượng lớn với token xác thực nội bộ.
- **Mở mọi định dạng video** — MP4, MKV, MOV, WEBM, AVI, WMV, MPG/MPEG, VOB, MPEG-TS, 3GP, RM/RMVB, MXF, FLV, OGV…, kể cả HEVC và video 10-bit. Định dạng nào trình soạn thảo không đọc được sẽ được ffmpeg chuyển sang H.264/MP3 (có lưu cache); nếu vẫn phát lỗi, ReelPane tự chuyển đổi và phát tiếp từ đúng vị trí. Riêng `.ts`, `.mod`, `.ogg`, `.tod` mở bằng **Open with ReelPane** vì trùng đuôi với loại file khác.
- **Mở nhanh từ mọi nơi** — nút **Open Video** ở thanh trạng thái dưới cùng, phím tắt `Ctrl+Alt+V`, menu chuột phải Explorer hoặc bấm trực tiếp file `.mp4`, `.mov`, `.mkv`, `.webm`.
- **Tua từng frame chính xác** — phím `,` / `.` kèm hiển thị mili-giây và số thứ tự khung hình (`F126`).
- **Khuếch đại âm lượng 200%** — đẩy âm lượng bằng Web Audio API GainNode (nhấp đúp thanh trượt để về `100%`).
- **Lặp A–B & Khung an toàn 9:16** — vòng lặp đoạn (`A` / `B` / `Esc`), khung an toàn TikTok/Reels (`T`) và xuất ảnh khung hình PNG gốc (`S`).

<p align="center">
  <img src="https://raw.githubusercontent.com/hungson1002/ReelPane/main/docs/assets/reelpane-tools.png" alt="Khung an toàn 9:16 và menu công cụ responsive trên khung chia đôi" width="720">
</p>

## Giấy phép

Phát triển bởi **Huxon** ([hungson1002](https://github.com/hungson1002)). Giấy phép [MIT](LICENSE).
