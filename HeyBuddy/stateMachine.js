'use strict';

const STATES = Object.freeze({
  DISABLED: 'Disabled',
  IDLE: 'Idle',
  LISTENING: 'Listening',
  THINKING: 'Thinking',
  RESPONDING: 'Responding'
});

const EVENTS = Object.freeze({
  ENABLE: 'ENABLE',
  DISABLE: 'DISABLE',
  WAKE: 'WAKE',
  PTT: 'PTT',
  END_OF_SPEECH: 'END_OF_SPEECH',
  TIMEOUT: 'TIMEOUT',
  SUBMIT_TEXT: 'SUBMIT_TEXT',
  FIRST_TOKEN: 'FIRST_TOKEN',
  ANSWER_READY: 'ANSWER_READY',
  FOLLOW_UP: 'FOLLOW_UP',
  DISMISS: 'DISMISS',
  CANCEL: 'CANCEL'
});

// Pure transition table: TRANSITIONS[currentState][event] = nextState
const TRANSITIONS = Object.freeze({
  [STATES.DISABLED]: Object.freeze({
    [EVENTS.ENABLE]: STATES.IDLE
  }),
  [STATES.IDLE]: Object.freeze({
    [EVENTS.DISABLE]: STATES.DISABLED,
    [EVENTS.WAKE]: STATES.LISTENING,
    [EVENTS.PTT]: STATES.LISTENING,
    [EVENTS.SUBMIT_TEXT]: STATES.THINKING
  }),
  [STATES.LISTENING]: Object.freeze({
    [EVENTS.DISABLE]: STATES.DISABLED,
    [EVENTS.END_OF_SPEECH]: STATES.THINKING,
    [EVENTS.SUBMIT_TEXT]: STATES.THINKING,
    [EVENTS.TIMEOUT]: STATES.IDLE,
    [EVENTS.CANCEL]: STATES.IDLE
  }),
  [STATES.THINKING]: Object.freeze({
    [EVENTS.DISABLE]: STATES.DISABLED,
    [EVENTS.FIRST_TOKEN]: STATES.RESPONDING,
    [EVENTS.ANSWER_READY]: STATES.RESPONDING,
    [EVENTS.CANCEL]: STATES.IDLE,
    [EVENTS.DISMISS]: STATES.IDLE
  }),
  [STATES.RESPONDING]: Object.freeze({
    [EVENTS.DISABLE]: STATES.DISABLED,
    [EVENTS.WAKE]: STATES.LISTENING,
    [EVENTS.PTT]: STATES.LISTENING,
    [EVENTS.FOLLOW_UP]: STATES.LISTENING,
    [EVENTS.SUBMIT_TEXT]: STATES.THINKING,
    [EVENTS.DISMISS]: STATES.IDLE,
    [EVENTS.TIMEOUT]: STATES.IDLE,
    [EVENTS.CANCEL]: STATES.LISTENING
  })
});

class AssistantStateMachine {
  constructor(opts = {}) {
    const initial = opts.initialState && Object.values(STATES).includes(opts.initialState)
      ? opts.initialState
      : STATES.DISABLED;
    this._state = initial;
    this._logger = typeof opts.logger === 'function' ? opts.logger : (msg => console.warn(msg));
    this._listeners = new Set();
    this._data = {
      question: '',
      partial: '',
      title: '',
      answer: '',
      sources: [],
      pendingAction: null,
      searching: false,
      error: '',
      followUpUntil: 0,
      lastTransition: null
    };
  }

  get state() {
    return this._state;
  }

  can(event) {
    const row = TRANSITIONS[this._state];
    return !!(row && Object.prototype.hasOwnProperty.call(row, event));
  }

  onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  getSnapshot() {
    return {
      state: this._state,
      ...this._data,
      sources: Array.isArray(this._data.sources) ? [...this._data.sources] : []
    };
  }

  updateData(patch) {
    if (!patch || typeof patch !== 'object') return this.getSnapshot();
    Object.assign(this._data, patch);
    this._emit({ from: this._state, to: this._state, event: 'DATA', payload: patch });
    return this.getSnapshot();
  }

  send(event, payload = {}) {
    const row = TRANSITIONS[this._state];
    const next = row && row[event];
    if (!next) {
      this._logger(`[HeyBuddy] Illegal transition ignored: ${this._state} --(${event})--> ?`);
      return false;
    }

    const from = this._state;
    this._state = next;

    if (next === STATES.DISABLED || next === STATES.IDLE) {
      this._data.partial = '';
      this._data.searching = false;
      this._data.pendingAction = null;
      this._data.followUpUntil = 0;
      if (event === EVENTS.CANCEL || event === EVENTS.DISMISS || event === EVENTS.DISABLE) {
        this._data.error = '';
      }
    } else if (next === STATES.LISTENING) {
      this._data.partial = '';
      this._data.searching = false;
      this._data.error = '';
      this._data.followUpUntil = 0;
    } else if (next === STATES.THINKING) {
      if (payload && typeof payload.question === 'string') {
        this._data.question = payload.question.trim();
      }
      this._data.partial = '';
      this._data.title = '';
      this._data.answer = '';
      this._data.sources = [];
      this._data.pendingAction = null;
      this._data.searching = !!(payload && payload.searching);
      this._data.error = '';
      this._data.followUpUntil = 0;
    } else if (next === STATES.RESPONDING) {
      this._data.searching = false;
      if (payload && typeof payload.title === 'string') this._data.title = payload.title;
      if (payload && typeof payload.answer === 'string') this._data.answer = payload.answer;
      if (payload && Array.isArray(payload.sources)) this._data.sources = payload.sources;
      if (payload && 'pendingAction' in payload) this._data.pendingAction = payload.pendingAction;
      if (payload && typeof payload.error === 'string') this._data.error = payload.error;
      if (payload && typeof payload.followUpMs === 'number' && payload.followUpMs > 0) {
        this._data.followUpUntil = Date.now() + payload.followUpMs;
      }
    }

    this._data.lastTransition = { from, to: next, event, at: Date.now() };
    this._emit({ from, to: next, event, payload });
    return true;
  }

  _emit(detail) {
    const snapshot = this.getSnapshot();
    const evt = { ...detail, snapshot };
    for (const fn of this._listeners) {
      try { fn(evt); } catch {}
    }
  }
}

module.exports = { STATES, EVENTS, TRANSITIONS, AssistantStateMachine };
