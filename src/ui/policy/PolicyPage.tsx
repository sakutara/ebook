interface Section {
  title: string
  body: string[]
}

/** Nội dung chính sách. Mỗi mục gồm tiêu đề và các đoạn văn. */
export const POLICY_SECTIONS: Section[] = [
  {
    title: 'Điều 1. Bản chất và mục đích hoạt động',
    body: [
      'Tủ truyện Fiddle (sau đây gọi là "Webapp") là một dự án cá nhân, phi lợi nhuận, được lập ra với mục đích duy nhất là chia sẻ niềm đam mê đọc sách đến cộng đồng.',
    ],
  },
  {
    title: 'Điều 2. Cam kết miễn phí',
    body: [
      'Webapp cam kết cung cấp toàn bộ nội dung và tính năng miễn phí cho người đọc trong suốt thời gian hoạt động, cho đến khi Webapp ngừng hoạt động.',
    ],
  },
  {
    title: 'Điều 3. Nguồn nội dung',
    body: [
      'Webapp chỉ đăng tải những tác phẩm do chính Webapp thực hiện dịch. Webapp không đăng tải lại, sao chép hay sử dụng bản dịch của bất kỳ nguồn dịch nào khác.',
    ],
  },
  {
    title: 'Điều 4. Sử dụng khoản ủng hộ',
    body: [
      'Mọi khoản ủng hộ tự nguyện từ người đọc được sử dụng duy nhất cho việc mua token phục vụ dịch thêm truyện. Webapp không sử dụng khoản ủng hộ cho bất kỳ mục đích nào khác.',
    ],
  },
  {
    title: 'Điều 5. Quyền tác giả và quyền liên quan',
    body: [
      'Trường hợp cá nhân hoặc tổ chức là chủ sở hữu quyền tác giả cho rằng nội dung trên Webapp xâm phạm quyền hợp pháp của mình hoặc gây xung đột về lợi ích, xin vui lòng liên hệ với Fiddle qua email admin@fiddle.vn.',
      'Sau khi nhận được thông báo, Webapp sẽ gỡ bỏ tác phẩm có liên quan nhằm tránh phát sinh tranh chấp.',
    ],
  },
  {
    title: 'Điều 6. Không ghi nhận và không đánh dấu bản quyền',
    body: [
      'Webapp không đứng tên, không ghi nhận quyền sở hữu và không gắn dấu hiệu bản quyền lên bất kỳ sản phẩm nào do Webapp cung cấp.',
    ],
  },
  {
    title: 'Điều 7. Tải xuống, chia sẻ và phát hành lại',
    body: [
      'Webapp hoan nghênh mọi hành vi tải xuống, chia sẻ, phát tán và đăng tải lại (reup) sản phẩm xuất phát từ Webapp trên mọi nền tảng khác, với điều kiện nền tảng đó không thu phí người sử dụng.',
      'Trường hợp nền tảng có thu phí, Webapp đề nghị không thu phí đối với các sản phẩm có nguồn gốc từ Webapp.',
    ],
  },
  {
    title: 'Điều 8. Trách nhiệm của người đọc',
    body: [
      'Người đọc tự chịu hoàn toàn trách nhiệm đối với việc chia sẻ, phát tán nội dung của Webapp ra ngoài môi trường Webapp, bao gồm mọi hệ quả phát sinh từ hành vi đó.',
    ],
  },
]

export function PolicyPage() {
  return (
    <article aria-label="Chính sách" class="flex flex-col gap-6 py-4">
      <p class="text-fluid-sm text-ink-muted">
        Bằng việc truy cập và sử dụng Webapp, người đọc được xem là đã đọc, hiểu và đồng ý với các điều khoản dưới đây.
      </p>
      {POLICY_SECTIONS.map((s) => (
        <section key={s.title} class="flex flex-col gap-2">
          <h3 class="text-fluid-base font-semibold">{s.title}</h3>
          {s.body.map((p) => (
            <p key={p} class="text-fluid-base leading-relaxed">
              {p}
            </p>
          ))}
        </section>
      ))}
    </article>
  )
}
