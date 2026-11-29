// Block definitions are collected before inline references are parsed.
window.footnotes = function (md) {
  md.block.ruler.before('reference', 'footnote_definition', (state, start, end, silent) => {
    const line = state.getLines(start, start + 1, state.blkIndent, false);
    const match = /^\[\^([^\]\s]+)\]:[ \t]*(.*)$/.exec(line);
    if (!match) return false;
    if (silent) return true;
    const notes = state.env.notes ||= new Map();
    let next = start + 1;
    while (next < end && state.sCount[next] >= state.blkIndent + 4) next++;
    const continuation = state.getLines(start + 1, next, state.blkIndent + 4, false);
    notes.set(match[1], { text: match[2] + (continuation ? '\n' + continuation : ''), references: 0 });
    state.line = next;
    return true;
  });
  md.inline.ruler.before('link', 'footnote_reference', (state, silent) => {
    if (!state.src.startsWith('[^', state.pos)) return false;
    const match = /^\[\^([^\]\s]+)\]/.exec(state.src.slice(state.pos));
    const note = match && state.env.notes?.get(match[1]);
    if (!note) return false;
    if (!silent) {
      note.number ||= (state.env.noteCount = (state.env.noteCount || 0) + 1);
      state.push('footnote_reference', '', 0).meta = [note.number, ++note.references];
    }
    state.pos += match[0].length;
    return true;
  });
  md.renderer.rules.footnote_reference = (tokens, i) => {
    const [n, ref] = tokens[i].meta;
    return '<sup id="ref-' + n + '-' + ref + '"><a href="#note-' + n + '">' + n + '</a></sup>';
  };
  md.core.ruler.after('inline', 'footnote_list', state => {
    if (state.env.noteCount) state.tokens.push(new state.Token('footnote_list', '', 0));
  });
  md.renderer.rules.footnote_list = (_tokens, _index, _options, env) => {
    const notes = [...env.notes.values()].filter(note => note.references).sort((a, b) => a.number - b.number);
    const items = notes.map(note => {
      const backlinks = Array.from({ length: note.references }, (_, i) =>
        '<a href="#ref-' + note.number + '-' + (i + 1) + '" aria-label="Назад к ссылке">↩</a>');
      return '<li id="note-' + note.number + '">' + md.renderInline(note.text) + ' ' + backlinks.join(' ') + '</li>';
    });
    return '<section aria-label="Сноски"><hr><ol>' + items.join('') + '</ol></section>';
  };
};
