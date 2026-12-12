import type { VoiceCatalog, VoiceEntry } from './voice-catalog'

/**
 * Built-in catalog, used when R2 has no valid copy (design F). Ids are the ascii slugs of the
 * 25 vendored preset names. `rollout: 'on'`: Turbo is offered to every reader (owner decision,
 * 2026-12-12, before the real-device test). Set back to 'beta' to hide it again without a new R2 catalog.
 */
const VOICES: VoiceEntry[] = [
  // narrators, male young
  { id: 'thien-minh', preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator'] },
  { id: 'thai-son', preset: 'Thái Sơn', gender: 'male', age: 'young', roles: ['narrator'] },
  { id: 'thanh-binh', preset: 'Thanh Bình', gender: 'male', age: 'young', roles: ['narrator'] },
  // male old
  { id: 'duc-tri', preset: 'Đức Trí', gender: 'male', age: 'old', roles: ['narrator'] },
  { id: 'thien-tam-duc', preset: 'Thiền Tâm Đức', gender: 'male', age: 'old', roles: ['narrator'] },
  // female young
  { id: 'quynh-anh', preset: 'Quỳnh Anh', gender: 'female', age: 'young', roles: ['narrator'] },
  { id: 'ngoc-linh', preset: 'Ngọc Linh', gender: 'female', age: 'young', roles: ['narrator'] },
  { id: 'kim-thanh', preset: 'Kim Thanh', gender: 'female', age: 'young', roles: ['narrator'] },
  { id: 'thuc-doan', preset: 'Thục Đoan', gender: 'female', age: 'young', roles: ['narrator'] },
  { id: 'my-duyen', preset: 'Mỹ Duyên', gender: 'female', age: 'young', roles: ['narrator'] },
  // female old (also a dialogue voice)
  { id: 'mai-anh', preset: 'Mai Anh', gender: 'female', age: 'old', roles: ['narrator', 'dialogue'] },
  // dialogue, male young
  { id: 'hai-dang', preset: 'Hải Đăng', gender: 'male', age: 'young', roles: ['dialogue'] },
  { id: 'adam-bua', preset: 'Adam bựa', gender: 'male', age: 'young', roles: ['dialogue'] },
  { id: 'quoc-tuan', preset: 'Quốc Tuấn', gender: 'male', age: 'young', roles: ['dialogue'] },
  { id: 'quang-son', preset: 'Quang Sơn', gender: 'male', age: 'young', roles: ['dialogue'] },
  { id: 'minh-duc', preset: 'Minh Đức', gender: 'male', age: 'young', roles: ['dialogue'] },
  { id: 'minh-triet', preset: 'Minh Triết', gender: 'male', age: 'young', roles: ['dialogue'] },
  // dialogue, male old
  { id: 'adam', preset: 'Adam', gender: 'male', age: 'old', roles: ['dialogue'] },
  { id: 'pham-tuyen', preset: 'Phạm Tuyên', gender: 'male', age: 'old', roles: ['dialogue'] },
  { id: 'xuan-vinh', preset: 'Xuân Vĩnh', gender: 'male', age: 'old', roles: ['dialogue'] },
  // dialogue, female young
  { id: 'truc-ly', preset: 'Trúc Ly', gender: 'female', age: 'young', roles: ['dialogue'] },
  { id: 'doan-trang', preset: 'Đoan Trang', gender: 'female', age: 'young', roles: ['dialogue'] },
  { id: 'ngoc-tran', preset: 'Ngọc Trân', gender: 'female', age: 'young', roles: ['dialogue'] },
  { id: 'thuy-dung', preset: 'Thùy Dung', gender: 'female', age: 'young', roles: ['dialogue'] },
  // dialogue, female old
  { id: 'ngoc-huyen', preset: 'Ngọc Huyền', gender: 'female', age: 'old', roles: ['dialogue'] },
]

export const BUILTIN_VOICE_CATALOG: VoiceCatalog = {
  version: 1,
  updatedAt: '2026-12-12T00:00:00Z',
  model: 'vieneu-v3-turbo',
  rollout: 'on',
  voices: VOICES,
  narrators: {
    default: 'thien-minh',
    genres: {
      'Kinh dị': 'duc-tri',
      'Linh dị': 'duc-tri',
      'Trinh thám': 'duc-tri',
      'Huyền nghi': 'duc-tri',
      'Ngôn tình': 'quynh-anh',
      'Đam mỹ': 'quynh-anh',
      'Bách hợp': 'quynh-anh',
      'Thanh xuân': 'quynh-anh',
      'Tiên hiệp': 'thien-minh',
      'Huyền huyễn': 'thien-minh',
      'Kiếm hiệp': 'thien-minh',
      'Võ hiệp': 'thien-minh',
      'Lịch sử': 'thien-minh',
      'Quân sự': 'thien-minh',
      'Khoa huyễn': 'thai-son',
      'Đô thị': 'thai-son',
      'Hệ thống': 'thai-son',
      'Võng du': 'thai-son',
      'Gia đấu': 'ngoc-linh',
      'Cung đấu': 'ngoc-linh',
      'Điền văn': 'ngoc-linh',
      'Cổ đại': 'ngoc-linh',
    },
  },
  source: 'builtin',
}
