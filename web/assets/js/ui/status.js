import { icon } from '../pixel/icons.js';

const MARKS = { ok: 'check', bad: 'cross' };

export function createStatus(node) {
  return {
    show(state, message = '') {
      node.dataset.state = state;
      node.replaceChildren(...(MARKS[state] ? [icon(MARKS[state], { scale: 1 })] : []), message);
    },
  };
}
