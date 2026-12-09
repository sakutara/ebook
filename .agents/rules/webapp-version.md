# Quy tắc phiên bản Webapp
- Mọi thay đổi mã nguồn trong `src/` của `/Users/sakutara/Work/ebook` phải tăng `"version"` trong `package.json` (`node scripts/bump-version.mjs patch|minor`).
- Với tính năng mới (tăng `minor`), bắt buộc thêm entry tương ứng lên đầu `CHANGELOG` trong `src/changelog.ts`.
- Đọc `/Users/sakutara/Work/ebook/.agents/skills/webapp/SKILL.md` trước khi build/deploy webapp.
