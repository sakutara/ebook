---
name: webapp
description: Quy trình phát triển, quản lý phiên bản (auto-bump version & changelog), kiểm thử, build và deploy cho ứng dụng web Tủ truyện Fiddle (/Users/sakutara/Work/ebook). Dùng skill này mỗi khi chỉnh sửa mã nguồn webapp, UI, PWA, hoặc Worker/Deployer trong repo ebook.
---

# Quy trình phát triển & cập nhật phiên bản Webapp (`ebook`)

Mọi chỉnh sửa trong `/Users/sakutara/Work/ebook` **BẮT BUỘC** cập nhật phiên bản trước khi build và push lên `main`:

## 1. Quy tắc tăng phiên bản (`package.json` → `__APP_VERSION__`)
`package.json` trường `"version"` là nguồn chân lý duy nhất cho `APP_VERSION` (được `vite.config.ts` inject vào `__APP_VERSION__`, hiển thị trong Cài đặt và popup "Có gì mới").

- **Sửa lỗi / tối ưu / chỉnh sửa nhỏ (`patch`: `x.y.(z+1)`)**:
  - Chạy `node scripts/bump-version.mjs patch` (hoặc hook `.githooks/pre-commit` sẽ tự động bump `patch` nếu `src/` thay đổi mà `package.json` chưa đổi version).
  - Không cần thêm entry mới vào `src/changelog.ts` (vẫn giữ nguyên `MAJOR.minor` khớp với `CHANGELOG[0]`).
- **Thêm tính năng mới / thay đổi UX lớn (`minor`: `x.(y+1).0`)**:
  - Chạy `node scripts/bump-version.mjs minor`.
  - **BẮT BUỘC** thêm 1 object mới lên **đầu** mảng `CHANGELOG` trong `src/changelog.ts` với `version` khớp đúng `x.(y+1).0` và 2–5 gạch đầu dòng ngắn gọn tiếng Việt để kích hoạt popup *"Có gì mới"* cho người dùng.

## 2. Kiểm thử & Build
1. Chạy `npm run test` (và `npm run worker:typecheck` nếu có sửa `worker/`).
2. Nếu sửa `worker/`, chạy `npm run worker:deploy`.
3. Commit & push lên `main` — hook `.githooks/pre-commit` sẽ tự động kiểm tra/bump `patch` (nếu quên), chạy `npm run build` tạo `docs/` và stage cùng commit.
