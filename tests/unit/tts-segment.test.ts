import { describe, expect, it } from 'vitest'
import { extractUtterances, indexAtRange, rangeOf, splitDialogue } from '../../src/tts/segment'
import { chapterMarks, createBookText } from '../../src/tts/book-text'

const doc = (body: string) => new DOMParser().parseFromString(`<html><body>${body}</body></html>`, 'text/html')
const texts = (body: string) => extractUtterances(doc(body)).map((u) => u.text)

describe('tts segment', () => {
  it('audiobook.text.sentences: splits sentences and keeps inline markup together', () => {
    expect(texts('<p>Mưa <b>rơi</b>. Gió\n  thổi! Ai đó?</p><p>Hết…</p>')).toEqual(['Mưa rơi.', 'Gió thổi!', 'Ai đó?', 'Hết…'])
  })

  it('audiobook.text.numbers: decimals and abbreviations do not end a sentence', () => {
    expect(texts('<p>Giá 3.5 đồng ở TP. Hà Nội. Xong.</p>')).toEqual(['Giá 3.5 đồng ở TP. Hà Nội.', 'Xong.'])
  })

  it('audiobook.text.skip: ruby, notes, scripts and empty blocks are not read', () => {
    expect(texts('<p>Chữ<ruby>a<rt>b</rt></ruby> này<a href="#n"><sup>1</sup></a>.</p><script>x</script><p> </p>')).toEqual(['Chữa này.'])
  })

  it('audiobook.text.ranges: each range yields its own text', () => {
    const list = extractUtterances(doc('<p>Một <i>hai</i> ba. Bốn năm.</p>'))
    expect(list.map((u) => rangeOf(u).toString())).toEqual(['Một hai ba.', 'Bốn năm.'])
  })

  it('audiobook.text.pauses: paragraph and scene breaks are marked', () => {
    const list = extractUtterances(doc('<p>A a. B b.</p><p>***</p><p>C c.</p>'))
    expect(list.map((u) => u.pause)).toEqual(['sentence', 'scene', 'paragraph'])
  })

  it('audiobook.text.dialogue: quoted speech and dash lines are dialogue, quoted terms are not', () => {
    const list = extractUtterances(doc('<p>Lão nói: “Đi đi!” rồi quay lưng.</p><p>- Ta không đi.</p><p>Gọi là “kiếm khí” đó.</p>'))
    expect(list.map((u) => [u.text, u.dialogue])).toEqual([
      ['Lão nói:', false],
      ['“Đi đi!”', true],
      ['rồi quay lưng.', false],
      ['Ta không đi.', true],
      ['Gọi là “kiếm khí” đó.', false],
    ])
    expect(splitDialogue('"Một." "Hai."').filter((s) => s.dialogue)).toHaveLength(2)
  })

  it('audiobook.text.long: long sentences are cut, losing no word', () => {
    const s = `${Array.from({ length: 120 }, (_, i) => `chữ${i}${i % 15 === 14 ? ',' : ''}`).join(' ')}.`
    const parts = texts(`<p>${s}</p>`)
    expect(parts.length).toBeGreaterThan(2)
    expect(parts.every((x) => x.length <= 260)).toBe(true)
    expect(parts.join(' ')).toBe(s)
  })

  it('audiobook.text.start: finds the sentence at the top of the visible page', () => {
    const d = doc('<p>Một hai. Ba bốn.</p><p>Năm sáu.</p>')
    const list = extractUtterances(d)
    const r = d.createRange()
    const node = d.querySelector('p')!.firstChild!
    r.setStart(node, 11) // inside "Ba bốn."
    expect(indexAtRange(list, r)).toBe(1)
    r.setStart(d.querySelectorAll('p')[1].firstChild!, 0)
    expect(indexAtRange(list, r)).toBe(2)
  })

  it('audiobook.text.chapters: chapter starts come from the table of contents', async () => {
    const docs = [doc('<p>Bìa.</p>'), doc('<h1>Chương 1</h1><p>A.</p><h2 id="c2">Chương 2</h2><p>B.</p>'), doc('<p>Tiếp theo.</p>')]
    const toc = [
      { label: '1', href: 'x1.xhtml' },
      { label: '2', href: 'x1.xhtml#c2' },
    ]
    const text = createBookText({
      sections: () => [{ href: 'x0.xhtml' }, { href: 'x1.xhtml' }, { href: 'x2.xhtml' }],
      toc: () => toc,
      sectionDocument: async (i) => docs[i],
    })
    expect((await text.utterances(0)).map((u) => u.chapterStart)).toEqual([false])
    expect((await text.utterances(1)).map((u) => u.chapterStart)).toEqual([true, false, true, false])
    expect((await text.utterances(2)).map((u) => u.chapterStart)).toEqual([false])
    expect(text.fromRendered(1, docs[1]).map((u) => u.text)).toEqual((await text.utterances(1)).map((u) => u.text))
    expect(chapterMarks([]).empty).toBe(true)
  })

  it('audiobook.dialogue.voice: extracts trimmed speaker from block and inline data-character, ignoring bare character', () => {
    const list = extractUtterances(
      doc(
        '<p data-character="  Trần Mộ  ">“Đi thôi.”</p>' +
          '<p>Lão nói: <span data-character="Lý Tư">“Đứng lại!”</span> rồi quay lưng.</p>' +
          '<p character="Vô Danh">“Không.”</p>',
      ),
    )
    expect(list.map((u) => ({ text: u.text, speaker: u.speaker, dialogue: u.dialogue }))).toEqual([
      { text: '“Đi thôi.”', speaker: 'Trần Mộ', dialogue: true },
      { text: 'Lão nói:', speaker: undefined, dialogue: false },
      { text: '“Đứng lại!”', speaker: 'Lý Tư', dialogue: true },
      { text: 'rồi quay lưng.', speaker: undefined, dialogue: false },
      { text: '“Không.”', speaker: undefined, dialogue: true },
    ])

    const unquoted = extractUtterances(doc('<p data-character="Trần Mộ">Hắn gật đầu.</p>'))
    expect(unquoted[0].speaker).toBe('Trần Mộ')
    expect(unquoted[0].dialogue).toBe(true)
  })

  it('audiobook.dialogue.indexes: utterance indexes are identical with and without data-character markup', () => {
    const plain = extractUtterances(doc('<p>Lão nói: “Đi đi!” rồi quay lưng.</p><p>“Được.”</p>'))
    const marked = extractUtterances(
      doc('<p>Lão nói: <span data-character="Lý Tư">“Đi đi!”</span> rồi quay lưng.</p><p data-character="Trần Mộ">“Được.”</p>'),
    )
    expect(marked.map((u) => u.text)).toEqual(plain.map((u) => u.text))
    expect(marked.length).toBe(plain.length)
  })
})
