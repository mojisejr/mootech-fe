// #570 — WIRING teeth: the friend you just created IS the friend the screen now holds.
//
// WHY THIS FILE EXISTS. ฟีม hit this by hand: "เพิ่มดวงคนใหม่แล้วไม่ผูกดวงเลย ต้องกดดูที่เลือกเพื่อน/คู่รัก
// อีกที แล้วจะเจอรายชื่อที่พึ่งเพิ่มไป". The value needed to fix it was already in hand — v1's create echoes
// the saved row back — and the screen simply dropped it (CompatibilityScreen.tsx `onCreate` refetched quota
// and returned). Every pure test in scripts/compatibility.test.ts stayed green through that whole bug,
// because a mapper nobody calls maps correctly. So the assertion that cannot be faked is made on the hook's
// OBSERVABLE STATE after createFriend resolves: person2, and the value canViewResult reads.
//
// 🔴 MUTANT CONTRACT (each turns a named test below red):
//   M1  drop `if (input) selectFriend(input)` from createFriend     → "คนที่เพิ่งสร้างกลายเป็น person2" reddens
//   M2  select with the FORM's data instead of the created row's id → "id ที่วางคือ id ที่ฐานข้อมูลคืนมา" reddens
//   M3  createdFriendToSelectInput returns an input when id is ''   → "ไม่มี id แปลว่าไม่ได้เลือก" reddens
//   M4  friendInputToPerson ignores input.dob/input.time            → "วันเกิดมาทันทีไม่ต้องรอ detail" reddens
//   M5  create failure still selects                                → "สร้างไม่สำเร็จห้ามแตะ person2" reddens
//
// .tsx = invisible to the pre-push tsx lane by extension; registered in vitest.config.mts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react'

const cookies: Record<string, string> = {}
const axiosMock = vi.hoisted(() => vi.fn())
vi.mock('axios', () => ({ default: axiosMock }))
vi.mock('react-cookie', () => ({ useCookies: () => [cookies] }))

vi.mock('next/router', () => ({ useRouter: () => ({ query: {}, isReady: true, push: vi.fn() }) }))
const userGet = vi.fn()
const createApi = vi.fn()
const detailApi = vi.fn()
const updateProfileApi = vi.fn()
vi.mock('@/constants/api/api-user-get', () => ({ UserGetById: (...a: unknown[]) => userGet(...a) }))
vi.mock('@/constants/api/api-member-with-friend-create', () => ({
  MemberWithFriendCreateWithStatusApi: (...a: unknown[]) => createApi(...a),
}))
vi.mock('@/constants/api/api-member-with-friend-get-detail', () => ({
  MemberWithFriendGetDetailApi: (...a: unknown[]) => detailApi(...a),
}))
vi.mock('@/constants/api/api-member-with-friend-update-profile', () => ({
  MemberWithFriendUpdateProfileWithStatusApi: (...a: unknown[]) => updateProfileApi(...a),
}))

import { useCompatibility } from '@/features/v2-service/hooks/useCompatibility'
import { resolveCompatibilityKind } from '@/features/v2-service/compatibility'
import { AddFriendSheet } from '@/features/v2-service/components/AddFriendSheet'
import { createdFriendToSelectInput, friendInputToPerson } from '@/features/v2-service/compatibility-api'

const CONFIG = resolveCompatibilityKind('love')!
const USER_ID = 'deadbeef-0000-4000-a000-000000000001'

const FORM = {
  name: 'โปเตโต้',
  birthDay: '1992-02-02',
  time: '09:30',
  isRememberTime: true,
  imageProfile: 'https://x/f.png',
  gender: 'FEMALE' as const,
}

// ✓ SHAPE TRACED, NOT GUESSED. mootech-be member-with-friend.service.ts:127-143 builds a MemberWithFriend
// entity and returns `repository.save(entity)`, so the resolved value is the saved ROW — the generated key
// included (member-with-friend-entity.model.ts:5-6 `@PrimaryGeneratedColumn('uuid') id`). These are that
// row's fields, snake_case as the entity declares them.
const CREATED_ROW = {
  id: 'friend-uuid-1',
  user_id: USER_ID,
  name: 'โปเตโต้',
  surname: '',
  picture_url: 'https://x/f.png',
  dob: '1992-02-02',
  time: '09:30',
  is_remember_time: true,
  gender: 'FEMALE',
}

beforeEach(() => {
  cookies['cookie-mumate-id'] = USER_ID
  cookies['cookie-mumate-name'] = 'ฟีม'
  userGet.mockReset().mockResolvedValue({ user_id: USER_ID, name: 'ฟีม', dob: '1990-01-01', time: '08:00' })
  createApi.mockReset().mockResolvedValue({ ok: true, status: 200, data: CREATED_ROW })
  detailApi.mockReset().mockResolvedValue({ dob: '1992-02-02', time: '09:30' })
  updateProfileApi.mockReset()
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

/** Mount the hook and wait until person1 has resolved, which is where every case below starts. */
async function mounted() {
  const r = renderHook(() => useCompatibility(CONFIG))
  await waitFor(() => expect(r.result.current.loadingPerson1).toBe(false))
  return r
}

describe('#570 — บันทึกเพื่อนใหม่แล้วชื่อต้องอยู่ในช่องเลือกทันที', () => {
  it('คนที่เพิ่งสร้างกลายเป็น person2 โดยไม่ต้องเปิดชีทเลือกอีกรอบ', async () => {
    const r = await mounted()
    expect(r.result.current.person2).toBeNull() // control: nothing selected before the create

    await act(async () => {
      const res = await r.result.current.createFriend(FORM)
      expect(res).toMatchObject({ ok: true, selected: true })
    })

    // The assertion is on STATE, not on "a function was called": a call that places the wrong person, or
    // places nobody, passes a toHaveBeenCalled check and fails this one.
    expect(r.result.current.person2).not.toBeNull()
    expect(r.result.current.person2!.name).toBe('โปเตโต้')
    // and the button the user presses next is live — DoD row 2. canViewResult is the real hook value here,
    // never a stand-in (useCompatibility.ts returns `person1 !== null && person2 !== null`).
    expect(r.result.current.canViewResult).toBe(true)
  })

  it('id ที่วางคือ id ที่ฐานข้อมูลคืนมา ไม่ใช่ค่าที่ประกอบจากฟอร์ม', async () => {
    const r = await mounted()
    await act(async () => {
      await r.result.current.createFriend(FORM)
    })
    // This is the value the result slice sends to calculate. The form has no id at all, so an implementation
    // that echoes the form cannot produce this string by accident.
    expect(r.result.current.person2!.id).toBe('friend-uuid-1')
    // and the detail read that enriches person2 was asked for THAT id, not for anything else
    await waitFor(() => expect(detailApi).toHaveBeenCalledWith('friend-uuid-1'))
  })

  it('วันเกิดมาทันทีไม่ต้องรอ detail — จอไม่เคยแสดงแถวว่าง', async () => {
    // The detail GET never resolves in this case. Before #570 that left dob/time blank until it did; the
    // created row already carries them, so the row is complete the moment the sheet closes.
    detailApi.mockReset().mockReturnValue(new Promise(() => {}))
    const r = await mounted()
    await act(async () => {
      await r.result.current.createFriend(FORM)
    })
    expect(r.result.current.person2!.dob).toBe('1992-02-02')
    expect(r.result.current.person2!.time).toBe('09:30')
  })

  it('ไม่มี id แปลว่าไม่ได้เลือก และผลลัพธ์ต้องบอกออกมา ไม่ใช่เงียบ', async () => {
    createApi.mockReset().mockResolvedValue({ ok: true, status: 200, data: { ...CREATED_ROW, id: '' } })
    const r = await mounted()
    let res: unknown
    await act(async () => {
      res = await r.result.current.createFriend(FORM)
    })
    // the create itself still succeeded — the friend EXISTS, we just cannot address them
    expect(res).toMatchObject({ ok: true, selected: false })
    expect(r.result.current.person2).toBeNull()
    expect(r.result.current.canViewResult).toBe(false)
    expect(detailApi).not.toHaveBeenCalled() // no id ⇒ nothing to read a detail for
  })

  it('สร้างไม่สำเร็จห้ามแตะ person2', async () => {
    createApi.mockReset().mockResolvedValue({ ok: false, kind: 'http', status: 410, data: { error: 'quota' } })
    const r = await mounted()
    let res: unknown
    await act(async () => {
      res = await r.result.current.createFriend(FORM)
    })
    expect(res).toMatchObject({ ok: false, reason: 'quota' })
    expect(r.result.current.person2).toBeNull()
    expect(detailApi).not.toHaveBeenCalled()
  })

  it('เลือกจากลิสต์ยังเป็นเหมือนเดิม — createFriend ไม่ได้เปลี่ยนเส้นเดิม', async () => {
    // Negative control for M4: the v1 modal gives no dob/time, and it must still yield a blank birthdate
    // that the detail fills in. If friendInputToPerson started inventing values this would go red.
    const fromModal = friendInputToPerson({ id: 'f-9', name: 'เพื่อนเก่า', picture_url: 'p' })
    expect(fromModal.dob).toBe('')
    expect(fromModal.time).toBe('')

    const r = await mounted()
    act(() => {
      r.result.current.selectFriend({ id: 'f-9', name: 'เพื่อนเก่า' })
    })
    await waitFor(() => expect(r.result.current.person2!.dob).toBe('1992-02-02')) // enriched by the detail
  })
})

describe('#570 — createdFriendToSelectInput (pure)', () => {
  it('แถวที่ครบ → input ที่ selectFriend ใช้ได้', () => {
    expect(createdFriendToSelectInput(CREATED_ROW, 'ชื่อจากฟอร์ม')).toEqual({
      id: 'friend-uuid-1',
      name: 'โปเตโต้',
      surname: '',
      picture_url: 'https://x/f.png',
      dob: '1992-02-02',
      time: '09:30',
    })
  })

  it('ไม่มี id ทุกรูปแบบ → null', () => {
    expect(createdFriendToSelectInput(null, 'ก')).toBeNull()
    expect(createdFriendToSelectInput(undefined, 'ก')).toBeNull()
    expect(createdFriendToSelectInput({}, 'ก')).toBeNull()
    expect(createdFriendToSelectInput({ id: '' }, 'ก')).toBeNull()
    expect(createdFriendToSelectInput({ id: '   ' }, 'ก')).toBeNull() // whitespace is not an id
    expect(createdFriendToSelectInput({ id: 123 as unknown as string }, 'ก')).toBeNull()
    expect(createdFriendToSelectInput({ id: 'x', error: 'boom' }, 'ก')).toBeNull()
  })

  it('แถวไม่มีชื่อ → ใช้ชื่อที่ผู้ใช้พิมพ์ ไม่ใช่ช่องว่าง', () => {
    expect(createdFriendToSelectInput({ id: 'x', name: null }, 'ชื่อจากฟอร์ม')?.name).toBe('ชื่อจากฟอร์ม')
  })
})


describe('friend-create failure: preserve the form and explain only what the API proved', () => {
  const cases = [
    { response: { ok: false, kind: 'http', status: 401, data: { error: 'PRIVATE-DETAIL' } }, reason: 'identity', copy: 'ยืนยันบัญชีไม่ได้' },
    { response: { ok: false, kind: 'http', status: 404, data: { error: 'PRIVATE-DETAIL' } }, reason: 'identity', copy: 'ยืนยันบัญชีไม่ได้' },
    { response: { ok: false, kind: 'http', status: 409, data: { error: 'PRIVATE-DETAIL' } }, reason: 'identity', copy: 'ยืนยันบัญชีไม่ได้' },
    { response: { ok: false, kind: 'http', status: 410, data: { error: 'PRIVATE-DETAIL' } }, reason: 'quota', copy: 'รายชื่อเพื่อนเต็มแล้ว' },
    { response: { ok: false, kind: 'http', status: 400, data: { error: 'PRIVATE-DETAIL' } }, reason: 'invalid', copy: 'ข้อมูลที่ส่งไม่ถูกต้อง' },
    { response: { ok: false, kind: 'http', status: 500, data: { error: 'PRIVATE-DETAIL' } }, reason: 'system', copy: 'บันทึกไม่สำเร็จ' },
    { response: { ok: false, kind: 'network', error: Error('PRIVATE-DETAIL') }, reason: 'network', copy: 'เชื่อมต่อไม่ได้' },
    { response: { ok: true, status: 200, data: { error: 'PRIVATE-DETAIL' } }, reason: 'system', copy: 'บันทึกไม่สำเร็จ' },
  ]

  function fillForm() {
    fireEvent.change(screen.getByTestId('add-friend-name'), { target: { value: 'ทดสอบ' } })
    fireEvent.change(screen.getByTestId('add-friend-year'), { target: { value: '2528' } })
    fireEvent.change(screen.getByTestId('add-friend-month'), { target: { value: '3' } })
    fireEvent.change(screen.getByTestId('add-friend-day'), { target: { value: '29' } })
    fireEvent.change(screen.getByTestId('add-friend-hour'), { target: { value: '9' } })
    fireEvent.change(screen.getByTestId('add-friend-minute'), { target: { value: '30' } })
  }

  it.each(cases)('$reason ($copy) keeps valid synthetic BE date and fields on screen', async ({ response, reason, copy }) => {
    const r = await mounted()
    const onClose = vi.fn()
    createApi.mockResolvedValue(response)
    const create = vi.fn(r.result.current.createFriend)
    render(<AddFriendSheet title="เลือกหุ้นส่วน" onCreate={create} onClose={onClose} />)
    fillForm()
    fireEvent.click(screen.getByTestId('add-friend-save'))
    await waitFor(() => expect(screen.getByTestId('add-friend-error').textContent).toContain(copy))
    expect(await create.mock.results[0].value).toMatchObject({ ok: false, reason })
    expect(createApi).toHaveBeenCalledWith(USER_ID, '1985-03-29', 'ทดสอบ', '', '09:30', 'MALE', true, '')
    expect(screen.getByTestId('add-friend-error').textContent).not.toContain('PRIVATE-DETAIL')
    expect((screen.getByTestId('add-friend-name') as HTMLInputElement).value).toBe('ทดสอบ')
    expect((screen.getByTestId('add-friend-day') as HTMLSelectElement).value).toBe('29')
    expect((screen.getByTestId('add-friend-hour') as HTMLSelectElement).value).toBe('9')
    expect((screen.getByTestId('add-friend-minute') as HTMLSelectElement).value).toBe('30')
    expect(onClose).not.toHaveBeenCalled()
    expect(r.result.current.person2).toBeNull()
    expect(detailApi).not.toHaveBeenCalled()
  })

  it.each([undefined, 'not-a-valid-id'])('missing/invalid MEMBER_ID (%s) fails locally before HTTP, actionable identity copy', async (id) => {
    if (id === undefined) delete cookies['cookie-mumate-id']
    else cookies['cookie-mumate-id'] = id
    const r = await mounted()
    const onClose = vi.fn()
    render(<AddFriendSheet onCreate={r.result.current.createFriend} onClose={onClose} />)
    fillForm()
    fireEvent.click(screen.getByTestId('add-friend-save'))
    await waitFor(() => expect(screen.getByTestId('add-friend-error').textContent).toContain('ยืนยันบัญชีไม่ได้'))
    expect(createApi).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect((screen.getByTestId('add-friend-name') as HTMLInputElement).value).toBe('ทดสอบ')
  })

  it('valid BE date/time sends exact API payload and closes only on real success', async () => {
    const r = await mounted()
    const onClose = vi.fn()
    render(<AddFriendSheet onCreate={r.result.current.createFriend} onClose={onClose} />)
    fillForm()
    fireEvent.click(screen.getByTestId('add-friend-save'))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(createApi).toHaveBeenCalledWith(USER_ID, '1985-03-29', 'ทดสอบ', '', '09:30', 'MALE', true, '')
    expect(screen.queryByTestId('add-friend-error')).toBeNull()
    expect(r.result.current.person2?.id).toBe(CREATED_ROW.id)
  })

  it('malformed civil date is blocked before HTTP', async () => {
    const r = await mounted()
    render(<AddFriendSheet onCreate={r.result.current.createFriend} onClose={vi.fn()} />)
    fillForm()
    fireEvent.change(screen.getByTestId('add-friend-month'), { target: { value: '2' } })
    expect(screen.getByTestId('add-friend-date-error')).toBeTruthy()
    expect((screen.getByTestId('add-friend-save') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('add-friend-save'))
    expect(createApi).not.toHaveBeenCalled()
  })
})


describe('real client wrapper contract (network stub only, no server call)', () => {
  it('status-aware variant POSTs same-origin with the same synthetic birth fields and keeps the response status; legacy remains bare-data', async () => {
    const api = await vi.importActual<typeof import('@/constants/api/api-member-with-friend-create')>('@/constants/api/api-member-with-friend-create')
    axiosMock.mockReset().mockResolvedValue({ status: 200, data: CREATED_ROW })
    const args = [USER_ID, '1985-03-29', 'ทดสอบ', '', '09:30', 'MALE', true, ''] as const
    expect(await api.MemberWithFriendCreateWithStatusApi(...args)).toEqual({ ok: true, status: 200, data: CREATED_ROW })
    expect(axiosMock).toHaveBeenCalledWith(expect.objectContaining({
      method: 'POST', url: '/api/member-with-friend',
      data: { user_id: USER_ID, dob: '1985-03-29', name: 'ทดสอบ', surname: '', time: '09:30', gender: 'MALE', is_remember_time: true, picture_url: '' },
    }))
    expect(await api.MemberWithFriendCreateApi(...args)).toEqual(CREATED_ROW)
    axiosMock.mockRejectedValueOnce({ response: { status: 410, data: { error: 'quota' } } })
    expect(await api.MemberWithFriendCreateWithStatusApi(...args)).toEqual({ ok: false, kind: 'http', status: 410, data: { error: 'quota' } })
    axiosMock.mockRejectedValueOnce({ response: { status: 410, data: { error: 'quota' } } })
    expect(await api.MemberWithFriendCreateApi(...args)).toEqual({ error: 'quota' })
    axiosMock.mockRejectedValueOnce(new Error('offline'))
    expect(await api.MemberWithFriendCreateWithStatusApi(...args)).toMatchObject({ ok: false, kind: 'network' })
    axiosMock.mockReset()
  })
})
