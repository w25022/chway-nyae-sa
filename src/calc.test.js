import { describe, it, expect } from 'vitest'
import { toSec, fmtDur, yen, shiftCalc, payFor, rolling7, periodRange } from './calc'

describe('toSec', () => {
  it('parses HH:MM:SS', () => expect(toSec('17:30:15')).toBe(17*3600+30*60+15))
  it('parses legacy HH:MM', () => expect(toSec('09:05')).toBe(9*3600+5*60))
  it('midnight is 0', () => expect(toSec('00:00:00')).toBe(0))
  it('null/empty returns null', () => { expect(toSec(null)).toBeNull(); expect(toSec('')).toBeNull() })
})
describe('fmtDur / yen', () => {
  it('formats hours minutes seconds', () => expect(fmtDur(3661)).toBe('1h 01m 01s'))
  it('zero', () => expect(fmtDur(0)).toBe('0h 00m 00s'))
  it('negative clamps to zero', () => expect(fmtDur(-500)).toBe('0h 00m 00s'))
  it('yen rounds and groups', () => expect(yen(6756.4)).toBe('¥6,756'))
})
describe('shiftCalc', () => {
  it('simple day shift, no late', () => expect(shiftCalc('09:00:00','17:00:00',0)).toEqual({paid:8*3600,late:0}))
  it('break deducted', () => expect(shiftCalc('09:00:00','17:00:00',60).paid).toBe(7*3600))
  it('evening into late-night', () => { const c=shiftCalc('17:00:00','23:30:00',60); expect(c.paid).toBe(5.5*3600); expect(c.late).toBe(1.5*3600) })
  it('overnight shift wraps', () => { const c=shiftCalc('22:00:00','02:00:00',0); expect(c.paid).toBe(4*3600); expect(c.late).toBe(4*3600) })
  it('early morning late until 05:00', () => expect(shiftCalc('03:00:00','07:00:00',0).late).toBe(2*3600))
  it('exactly 22:00 start is late', () => expect(shiftCalc('22:00:00','23:00:00',0).late).toBe(3600))
  it('exactly 05:00 end stops late', () => expect(shiftCalc('04:00:00','05:00:00',0).late).toBe(3600))
  it('break longer than shift clamps paid to 0', () => expect(shiftCalc('09:00:00','10:00:00',120).paid).toBe(0))
  it('missing end returns zeros', () => expect(shiftCalc('09:00:00',null,0)).toEqual({paid:0,late:0}))
  it('seconds precision', () => expect(shiftCalc('17:00:30','17:01:30',0).paid).toBe(60))
  it('legacy HH:MM accepted', () => expect(shiftCalc('09:00','12:00',0).paid).toBe(3*3600))
  it('full late-night window 22:00-05:00', () => expect(shiftCalc('22:00:00','05:00:00',0)).toEqual({paid:7*3600,late:7*3600}))
})
describe('payFor', () => {
  it('base pay', () => expect(payFor([{start_time:'09:00:00',end_time:'17:00:00',break_minutes:0}],1000,0.25).pay).toBe(8000))
  it('late-night premium added', () => { const r=payFor([{start_time:'22:00:00',end_time:'23:00:00',break_minutes:0}],1000,0.25); expect(r.pay).toBe(1250) })
  it('open shifts ignored', () => expect(payFor([{start_time:'09:00:00',end_time:null}],1000,0.25).paid).toBe(0))
  it('empty list', () => expect(payFor([],1150,0.25)).toEqual({paid:0,late:0,pay:0}))
  it('multiple shifts sum', () => { const r=payFor([{start_time:'09:00:00',end_time:'12:00:00'},{start_time:'13:00:00',end_time:'17:00:00'}],1000,0); expect(r.paid).toBe(7*3600) })
})
describe('rolling7', () => {
  const day=(d,h)=>({work_date:d,start_time:'09:00:00',end_time:`${String(9+h).padStart(2,'0')}:00:00`,break_minutes:0})
  it('worst 7-day window sums consecutive days', () => {
    const shifts=['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05','2026-12-06','2026-12-07'].map(d=>day(d,4))
    expect(rolling7(shifts).worst).toBe(28*3600)
  })
  it('days outside window not counted in worst', () => {
    const shifts=[day('2026-12-01',8),day('2026-12-20',8)]
    expect(rolling7(shifts).worst).toBe(8*3600)
  })
  it('open shifts ignored', () => expect(rolling7([{work_date:'2026-12-01',start_time:'09:00:00',end_time:null}]).worst).toBe(0))
  it('empty', () => expect(rolling7([])).toEqual({worst:0,current:0}))
})

describe('periodRange （締め日）', () => {
  it('month-end closing', () => expect(periodRange('2026-12', 0)).toEqual({start:'2026-12-01',end:'2026-12-31'}))
  it('15th closing', () => expect(periodRange('2026-12', 15)).toEqual({start:'2026-11-16',end:'2026-12-15'}))
  it('20th closing across year', () => expect(periodRange('2027-01', 20)).toEqual({start:'2026-12-21',end:'2027-01-20'}))
  it('25th closing', () => expect(periodRange('2026-12', 25)).toEqual({start:'2026-11-26',end:'2026-12-25'}))
})
describe('QA edge cases', () => {
  it('overnight with break in late window', () => { const c=shiftCalc('20:00:00','04:00:00',60); expect(c.paid).toBe(7*3600); expect(c.late).toBe(6*3600) })
  it('break eats non-late first', () => { const c=shiftCalc('17:00:00','23:00:00',60); expect(c.late).toBe(3600) })
  it('rolling7 worst across month boundary', () => {
    const day=(d)=>({work_date:d,start_time:'09:00:00',end_time:'13:00:00',break_minutes:0})
    const shifts=['2026-11-28','2026-11-29','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'].map(day)
    expect(rolling7(shifts).worst).toBe(28*3600)
  })
})

import { paidByDay, paidOnDate, calcShift } from './calc'
describe('audit fixes', () => {
  it('late-night boundary exact to the second', () => {
    expect(shiftCalc('21:59:30','22:00:30',0).late).toBe(30)
    expect(shiftCalc('04:59:30','05:00:30',0).late).toBe(30)
  })
  it('negative break does not inflate pay', () => expect(shiftCalc('09:00:00','17:00:00',-60).paid).toBe(8*3600))
  it('invalid times rejected', () => { expect(toSec('25:00:00')).toBeNull(); expect(toSec('ab:cd')).toBeNull(); expect(shiftCalc('99:99','17:00',0)).toEqual({paid:0,late:0}) })
  it('overnight paid split across calendar days', () => {
    const sh=[{work_date:'2026-12-17',start_time:'22:00:00',end_time:'06:00:00',break_minutes:0}]
    expect(paidByDay(sh)).toEqual({'2026-12-17':2*3600,'2026-12-18':6*3600})
    expect(paidOnDate(sh,'2026-12-18')).toBe(6*3600)
  })
  it('rolling7 from excludes old historical breach', () => {
    const day=(d)=>({work_date:d,start_time:'09:00:00',end_time:'17:00:00',break_minutes:0})
    const old=['2026-11-01','2026-11-02','2026-11-03','2026-11-04','2026-11-05'].map(day)
    expect(rolling7(old).worst).toBe(40*3600)
    expect(rolling7(old,{from:'2026-12-17'}).worst).toBe(0)
  })
  it('periodRange month-end is real last day', () => {
    expect(periodRange('2027-02',0).end).toBe('2027-02-28')
    expect(periodRange('2028-02',0).end).toBe('2028-02-29')
  })
  it('clock-out after >24h via end_date', () => {
    const c=calcShift({work_date:'2026-12-17',end_date:'2026-12-19',start_time:'09:00:00',end_time:'10:00:00',break_minutes:0})
    expect(c.paid).toBe(49*3600)
  })
  it('payFor sanitizes bad rate', () => expect(payFor([{start_time:'09:00:00',end_time:'17:00:00'}],NaN,NaN).pay).toBe(0))
})
