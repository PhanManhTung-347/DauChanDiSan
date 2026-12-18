import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// Minimal valid 1x1 transparent PNG (67 bytes) for local media upload & magic-byte checks.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

function isoDateOffset(daysOffset) {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  vnNow.setUTCDate(vnNow.getUTCDate() + daysOffset);
  return vnNow.toISOString().slice(0, 10);
}

function addDays(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

/**
 * Reusable end-to-end API flow suite against the Docker sandbox backend.
 *
 * Expected sandbox accounts (raw Firebase ID tokens):
 * - member:    standard active member (`demo-lan`, role THANH_VIEN)
 * - other:     second distinct active member (`demo-khoi`, role THANH_VIEN)
 * - admin:     active administrator (`demo-admin`, role QUAN_TRI)
 * - partner:   active partner manager (`demo-doi-tac`, role DOI_TAC, QUAN_LY on seeded partner)
 * - moderator: active heritage moderator (`demo-van-hoa`, role KIEM_DUYET_VAN_HOA)
 *
 * Returns `{ chatId, mediaPath, passed }` as persistence proof across container restarts.
 */
export async function flows({ base, member, other, admin, partner, moderator }) {
  assert.ok(isNonEmptyString(base), 'base URL is required');
  for (const [name, token] of Object.entries({ member, other, admin, partner, moderator })) {
    assert.ok(isNonEmptyString(token), `token "${name}" must be a non-empty Firebase ID token string`);
  }

  const apiBase = `${base.replace(/\/+$/, '')}/api`;
  const runId = crypto.randomUUID().slice(0, 8);
  const runTag = `E2E-${runId}`;
  const passed = [];

  async function request(method, path, { token, json, formData, expected, raw = false } = {}) {
    const url = `${apiBase}${path.startsWith('/') ? path : `/${path}`}`;
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    let body;
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    } else if (formData !== undefined) {
      body = formData;
    }

    const res = await fetch(url, { method, headers, body });

    if (raw) {
      const bytes = Buffer.from(await res.arrayBuffer());
      if (expected !== undefined) {
        const allowed = Array.isArray(expected) ? expected : [expected];
        assert.ok(
          allowed.includes(res.status),
          `${method} ${path} expected status ${allowed.join('/')} but got ${res.status}: ${bytes.toString('utf8', 0, 300)}`,
        );
      }
      return { status: res.status, headers: res.headers, bytes };
    }

    const text = await res.text();
    let data = null;
    if (text.length > 0) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (expected !== undefined) {
      const allowed = Array.isArray(expected) ? expected : [expected];
      assert.ok(
        allowed.includes(res.status),
        `${method} ${path} expected status ${allowed.join('/')} but got ${res.status}: ${text.slice(0, 400)}`,
      );
    }

    return { status: res.status, headers: res.headers, data, text };
  }

  async function uploadPng(token, filename = `e2e-${runId}.png`) {
    const formData = new FormData();
    formData.append('file', new Blob([PNG_1X1], { type: 'image/png' }), filename);
    const { data } = await request('POST', '/media', { token, formData, expected: 201 });
    assert.ok(isNonEmptyString(data?.path), 'upload response must include path');
    assert.ok(isNonEmptyString(data?.url), 'upload response must include url');
    return data.path;
  }

  async function step(name, fn) {
    const result = await fn();
    passed.push(name);
    return result;
  }

  // ---------------------------------------------------------------------------
  // 1. Health & Public Discovery Catalogs
  // ---------------------------------------------------------------------------
  const { aiStatus, hueProvince, places, daiNoi } = await step('health-and-public-discovery', async () => {
    await request('GET', '/health', { expected: 200 });

    const { data: status } = await request('GET', '/ai/trang-thai', { expected: 200 });
    assert.equal(status?.daCauHinh, true);
    assert.equal(status?.cheDo, 'PYTHON');
    assert.equal(status?.moHinh, 'dcds-vi-v3');

    const { data: catalogs } = await request('GET', '/di-san/danh-muc', { expected: 200 });
    assert.ok(Array.isArray(catalogs?.tinhThanh) && catalogs.tinhThanh.length > 0, 'provinces must be seeded');
    assert.ok(Array.isArray(catalogs?.loaiDiSan) && catalogs.loaiDiSan.length > 0, 'heritage types must be seeded');
    assert.ok(Array.isArray(catalogs?.chuDe) && catalogs.chuDe.length > 0, 'topics must be seeded');

    const hue = catalogs.tinhThanh.find((p) => p.ma === 'HUE') ?? catalogs.tinhThanh[0];
    assert.ok(hue?.tinhThanhId > 0, 'Huế province fixture missing');

    const { data: page } = await request('GET', '/di-san?kichThuoc=100', { expected: 200 });
    assert.ok(Array.isArray(page?.muc) && page.muc.length >= 2, 'at least 2 public heritage sites required');

    const hueSite = page.muc.find((d) => d.slug === 'dai-noi-hue') ?? page.muc[0];
    const { data: detail } = await request('GET', `/di-san/${encodeURIComponent(hueSite.slug)}`, { expected: 200 });
    assert.equal(detail?.diSan?.diSanId, hueSite.diSanId);
    assert.ok(Array.isArray(detail?.gioThamQuan));
    assert.ok(Array.isArray(detail?.tuLieu));

    const { data: nearby } = await request(
      'GET',
      `/di-san/gan?viDo=${encodeURIComponent(hueSite.viDo)}&kinhDo=${encodeURIComponent(hueSite.kinhDo)}&banKinhM=10000`,
      { expected: 200 },
    );
    assert.ok(Array.isArray(nearby) && nearby.some((x) => x.diSanId === hueSite.diSanId), 'nearby search must include target heritage');

    await request('GET', '/luu-tru-an-uong', { expected: 200 });
    await request('GET', '/goi-y', { expected: 200 });
    await request('GET', '/cong-dong/xep-hang', { expected: 200 });
    await request('GET', '/bang-xep-hang', { expected: 200 });
    await request('GET', '/nhiem-vu', { expected: 200 });

    return { aiStatus: status, hueProvince: hue, places: page.muc, daiNoi: hueSite };
  });

  // ---------------------------------------------------------------------------
  // 2. Authentication, Profiles & Role Verification
  // ---------------------------------------------------------------------------
  const profiles = await step('auth-and-role-profiles', async () => {
    await request('GET', '/tai-khoan/toi', { expected: 401 });
    await request('GET', '/tai-khoan/toi', { token: 'invalid.jwt.token', expected: 401 });
    await request('GET', '/tai-khoan/ho-chieu', { expected: 401 });

    const [m, o, a, p, mod] = await Promise.all([
      request('GET', '/tai-khoan/toi', { token: member, expected: 200 }),
      request('GET', '/tai-khoan/toi', { token: other, expected: 200 }),
      request('GET', '/tai-khoan/toi', { token: admin, expected: 200 }),
      request('GET', '/tai-khoan/toi', { token: partner, expected: 200 }),
      request('GET', '/tai-khoan/toi', { token: moderator, expected: 200 }),
    ]);

    const me = m.data;
    const otherProfile = o.data;
    const adminProfile = a.data;
    const partnerProfile = p.data;
    const modProfile = mod.data;

    assert.notEqual(me.nguoiDungId, otherProfile.nguoiDungId, 'member and other must be distinct users');
    assert.ok(me.vaiTro.includes('THANH_VIEN') && !me.vaiTro.includes('QUAN_TRI'), 'member must be non-admin THANH_VIEN');
    assert.ok(otherProfile.vaiTro.includes('THANH_VIEN') && !otherProfile.vaiTro.includes('QUAN_TRI'), 'other must be non-admin THANH_VIEN');
    assert.ok(adminProfile.vaiTro.includes('QUAN_TRI'), 'admin must have QUAN_TRI role');
    assert.ok(partnerProfile.vaiTro.includes('DOI_TAC') && !partnerProfile.vaiTro.includes('QUAN_TRI'), 'partner must have DOI_TAC role');
    assert.ok(
      modProfile.vaiTro.includes('KIEM_DUYET_VAN_HOA') && !modProfile.vaiTro.includes('QUAN_TRI'),
      'moderator must have KIEM_DUYET_VAN_HOA role',
    );

    const { data: passport } = await request('GET', '/tai-khoan/ho-chieu', { token: member, expected: 200 });
    assert.equal(typeof passport?.tongDiSan, 'number');

    return { me, otherProfile, adminProfile, partnerProfile, modProfile };
  });

  // ---------------------------------------------------------------------------
  // 3. Media Upload, Magic-Byte Validation & Private Access Control
  //    (Returned `mediaPath` stays private & persisted for restart check)
  // ---------------------------------------------------------------------------
  const mediaPath = await step('media-upload-and-private-access', async () => {
    const anonForm = new FormData();
    anonForm.append('file', new Blob([PNG_1X1], { type: 'image/png' }), 'anon.png');
    await request('POST', '/media', { formData: anonForm, expected: 401 });

    const badForm = new FormData();
    badForm.append('file', new Blob(['not-an-image-payload'], { type: 'text/plain' }), 'bad.txt');
    await request('POST', '/media', { token: member, formData: badForm, expected: 400 });

    const path = await uploadPng(member, `persist-${runId}.png`);
    assert.ok(
      path.startsWith(`users/${profiles.me.nguoiDungId}/`) && path.endsWith('.png'),
      `unexpected media path format: ${path}`,
    );

    const query = `/media?path=${encodeURIComponent(path)}`;
    const ownerRes = await request('GET', query, { token: member, expected: 200, raw: true });
    assert.ok(ownerRes.headers.get('content-type')?.includes('image/png'), 'media download must return image/png');
    assert.equal(ownerRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(Buffer.compare(ownerRes.bytes, PNG_1X1), 0, 'downloaded bytes must match uploaded PNG');

    // Unattached private user media must be hidden from anonymous, other members, and even admin.
    await request('GET', query, { expected: 404, raw: true });
    await request('GET', query, { token: other, expected: 404, raw: true });
    await request('GET', query, { token: admin, expected: 404, raw: true });

    // Cross-owner media attachment guard on profile update.
    await request('PUT', '/tai-khoan/toi', {
      token: other,
      json: {
        hoTen: profiles.otherProfile.hoTen,
        anhDaiDienPath: path,
        choPhepCaNhanHoa: Boolean(profiles.otherProfile.choPhepCaNhanHoa),
      },
      expected: 400,
    });

    return path;
  });

  // ---------------------------------------------------------------------------
  // 4. AI Conversation, Deduplication, Conflict Guard, Feedback & Privacy
  //    (Returned `chatId` stays persisted for restart check)
  // ---------------------------------------------------------------------------
  const { chatId, aiMessageId, aiProposal } = await step('ai-conversation-dedup-and-privacy', async () => {
    const { data: intentRes } = await request('POST', '/ai/y-dinh', {
      token: member,
      json: { cauHoi: 'Lập hành trình đi Huế 2 ngày cho 2 người' },
      expected: 200,
    });
    assert.ok(isNonEmptyString(intentRes?.yDinh), 'intent endpoint must return non-empty yDinh');

    const { data: created } = await request('POST', '/ai/hoi-thoai', {
      token: member,
      json: { tieuDe: `[${runTag}] Hành trình Huế` },
      expected: 201,
    });
    const convId = created?.hoiThoaiId;
    assert.ok(Number.isInteger(convId) && convId > 0, 'conversation creation must return positive hoiThoaiId');

    const departureDate = isoDateOffset(14);
    const askKey = crypto.randomUUID();
    const askBody = {
      cauHoi: 'Lập hành trình đi Huế 2 ngày cho 2 người, tổng ngân sách 4 triệu',
      tinhThanhId: hueProvince.tinhThanhId,
      soNgay: 2,
      ngayKhoiHanh: departureDate,
      maYeuCau: askKey,
      tinNhanTruocId: 0,
      caNhanHoa: true,
    };

    const { data: firstReply } = await request('POST', `/ai/hoi-thoai/${convId}/tin-nhan`, {
      token: member,
      json: askBody,
      expected: 200,
    });
    assert.ok(Number.isInteger(firstReply?.tinNhanAiId) && firstReply.tinNhanAiId > 0, 'AI reply must return tinNhanAiId');
    assert.ok(isNonEmptyString(firstReply?.traLoi), 'AI reply must include traLoi text');

    if (aiStatus.cheDo === 'PYTHON') {
      // Idempotent replay with same MaYeuCau must return the exact same assistant message ID.
      const { data: replayed } = await request('POST', `/ai/hoi-thoai/${convId}/tin-nhan`, {
        token: member,
        json: askBody,
        expected: 200,
      });
      assert.equal(replayed?.tinNhanAiId, firstReply.tinNhanAiId, 'AI replay must return identical tinNhanAiId');

      // Stale TinNhanTruocId with a new MaYeuCau must fail with 409 Conflict.
      await request('POST', `/ai/hoi-thoai/${convId}/tin-nhan`, {
        token: member,
        json: {
          cauHoi: 'Giá vé Đại Nội Huế bao nhiêu?',
          tinhThanhId: hueProvince.tinhThanhId,
          maYeuCau: crypto.randomUUID(),
          tinNhanTruocId: 0,
        },
        expected: 409,
      });
    }

    await request('PUT', `/ai/tin-nhan/${firstReply.tinNhanAiId}/phan-hoi`, {
      token: member,
      json: { huuIch: true },
      expected: 204,
    });

    const { data: detail } = await request('GET', `/ai/hoi-thoai/${convId}`, {
      token: member,
      expected: 200,
    });
    assert.equal(detail?.hoiThoai?.hoiThoaiId, convId);
    assert.ok(Array.isArray(detail?.tinNhan) && detail.tinNhan.length >= 2, 'conversation must persist user + assistant turns');
    const savedAssistant = detail.tinNhan.find((m) => m.tinNhanAiId === firstReply.tinNhanAiId);
    assert.ok(savedAssistant, 'assistant message must be persisted in conversation detail');
    if (savedAssistant.boSung) {
      assert.equal(savedAssistant.boSung.feedback, true, 'feedback flag must persist on assistant message');
    }

    // Cross-user privacy on conversation, asking, archiving, and feedback.
    await request('GET', `/ai/hoi-thoai/${convId}`, { token: other, expected: 404 });
    await request('POST', `/ai/hoi-thoai/${convId}/tin-nhan`, {
      token: other,
      json: { cauHoi: 'Thử đọc trộm hội thoại' },
      expected: 404,
    });
    await request('PUT', `/ai/hoi-thoai/${convId}/luu-tru`, {
      token: other,
      json: { daLuuTru: true },
      expected: 404,
    });
    await request('PUT', `/ai/tin-nhan/${firstReply.tinNhanAiId}/phan-hoi`, {
      token: other,
      json: { huuIch: false },
      expected: 404,
    });

    return { chatId: convId, aiMessageId: firstReply.tinNhanAiId, aiProposal: firstReply };
  });

  // ---------------------------------------------------------------------------
  // 5. Save Trip from AI Proposal, RowVersion Concurrency, Progress & Privacy
  // ---------------------------------------------------------------------------
  const { tripId, tripStartDate } = await step('trip-save-from-ai-concurrency-and-progress', async () => {
    const startDate = aiProposal.ngayKhoiHanh || isoDateOffset(14);
    const days = Math.max(1, Number(aiProposal.soNgay) || 2);
    const endDate = addDays(startDate, days - 1);
    const hasAiPoints = Array.isArray(aiProposal.diem) && aiProposal.diem.length > 0;

    // Cross-user privacy: another user cannot import member's AI proposal.
    await request('POST', '/hanh-trinh', {
      token: other,
      json: {
        tieuDe: `[${runTag}] Unauthorized import`,
        ngayBatDau: startDate,
        ngayKetThuc: endDate,
        tinNhanAiId: aiMessageId,
      },
      expected: 404,
    });

    const createPayload = hasAiPoints
      ? {
          tieuDe: `[${runTag}] Chuyến đi Huế từ AI`,
          ngayBatDau: startDate,
          ngayKetThuc: endDate,
          moTa: 'Tạo từ đề xuất AI trong bài kiểm thử tự động.',
          tinNhanAiId: aiMessageId,
        }
      : {
          tieuDe: `[${runTag}] Chuyến đi Huế thủ công`,
          ngayBatDau: startDate,
          ngayKetThuc: endDate,
          moTa: 'Fallback điểm đến khi AI không trả kèm điểm.',
          diem: [{ ngay: 1, thuTu: 1, diSanId: daiNoi.diSanId, gio: '08:30:00', ghiChu: 'Tham quan sáng' }],
        };

    const { data: created } = await request('POST', '/hanh-trinh', {
      token: member,
      json: createPayload,
      expected: 201,
    });
    const id = created?.hanhTrinhId;
    assert.ok(Number.isInteger(id) && id > 0, 'trip creation must return positive hanhTrinhId');

    await request('GET', `/hanh-trinh/${id}`, { token: other, expected: 404 });

    const { data: detail } = await request('GET', `/hanh-trinh/${id}`, { token: member, expected: 200 });
    assert.equal(detail?.hanhTrinh?.hanhTrinhId, id);
    assert.ok(Array.isArray(detail?.diem) && detail.diem.length > 0, 'saved trip must contain stops');
    const v1 = detail.hanhTrinh.phienBan;
    assert.ok(isNonEmptyString(v1), 'trip detail must include rowversion phienBan');

    // LEN_KE_HOACH -> DANG_DI
    const { data: started } = await request('PUT', `/hanh-trinh/${id}/trang-thai`, {
      token: member,
      json: { phienBan: v1, trangThai: 'DANG_DI' },
      expected: 200,
    });
    assert.equal(started?.trangThai, 'DANG_DI');
    const v2 = started.phienBan;
    assert.notEqual(v2, v1, 'rowversion must advance after status change');

    // Stale PhienBan must return 409 Conflict.
    await request('PUT', `/hanh-trinh/${id}/trang-thai`, {
      token: member,
      json: { phienBan: v1, trangThai: 'HOAN_THANH' },
      expected: 409,
    });

    // Mark first stop visited (DA_DI).
    const firstStopId = detail.diem[0].diemHanhTrinhId;
    const { data: progressed } = await request('PUT', `/hanh-trinh/${id}/diem/${firstStopId}/tien-do`, {
      token: member,
      json: { phienBan: v2, trangThai: 'DA_DI' },
      expected: 200,
    });
    assert.equal(progressed?.trangThaiDiem, 'DA_DI');
    const v3 = progressed.phienBan;

    // Edit trip metadata with latest PhienBan.
    const { data: edited } = await request('PUT', `/hanh-trinh/${id}`, {
      token: member,
      json: {
        tieuDe: `[${runTag}] Chuyến đi Huế (đã cập nhật)`,
        ngayBatDau: startDate,
        ngayKetThuc: endDate,
        moTa: 'Cập nhật trong quy trình E2E.',
        trangThai: 'DANG_DI',
        anhBiaPath: null,
        videoPath: null,
        phienBan: v3,
        diem: null,
      },
      expected: 200,
    });
    const v4 = edited.phienBan;

    // DANG_DI -> HOAN_THANH
    const { data: completed } = await request('PUT', `/hanh-trinh/${id}/trang-thai`, {
      token: member,
      json: { phienBan: v4, trangThai: 'HOAN_THANH' },
      expected: 200,
    });
    assert.equal(completed?.trangThai, 'HOAN_THANH');

    // Invalid transition HOAN_THANH -> LEN_KE_HOACH must return 409.
    await request('PUT', `/hanh-trinh/${id}/trang-thai`, {
      token: member,
      json: { phienBan: completed.phienBan, trangThai: 'LEN_KE_HOACH' },
      expected: 409,
    });

    const { data: searchList } = await request('GET', `/hanh-trinh?q=${encodeURIComponent(runTag)}`, {
      token: member,
      expected: 200,
    });
    assert.ok(searchList?.muc?.some((t) => t.hanhTrinhId === id), 'trip list search must find newly created trip');

    return { tripId: id, tripStartDate: startDate };
  });

  // ---------------------------------------------------------------------------
  // 6. Journal CRUD, Private/Public Share & Linked Media Visibility
  // ---------------------------------------------------------------------------
  await step('journal-privacy-and-public-share', async () => {
    const journalPhoto = await uploadPng(member, `journal-${runId}.png`);
    const photoQuery = `/media?path=${encodeURIComponent(journalPhoto)}`;

    const { data: created } = await request('POST', `/so-tay/hanh-trinh/${tripId}`, {
      token: member,
      json: {
        tieuDe: `[${runTag}] Nhật ký cố đô`,
        noiDung: 'Ghi chép tự động cho kiểm thử quyền riêng tư và chia sẻ.',
        ngayGhi: tripStartDate,
        checkInId: null,
        anhBiaPath: journalPhoto,
        videoPath: null,
      },
      expected: 201,
    });
    const journalId = created?.nhatKyId;
    const shareCode = created?.maChiaSe;
    assert.ok(Number.isInteger(journalId) && journalId > 0);
    assert.ok(isNonEmptyString(shareCode));

    try {
      // Private before sharing.
      await request('GET', `/so-tay/${journalId}`, { token: other, expected: 404 });
      await request('GET', `/so-tay/chia-se/${shareCode}`, { expected: 404 });
      await request('GET', photoQuery, { expected: 404, raw: true });

      // Enable public sharing -> shared journal and its cover photo become anonymously readable.
      const { data: pub } = await request('PUT', `/so-tay/${journalId}/chia-se`, {
        token: member,
        json: { congKhai: true },
        expected: 200,
      });
      assert.equal(pub?.congKhai, true);

      const { data: shared } = await request('GET', `/so-tay/chia-se/${shareCode}`, { expected: 200 });
      assert.equal(shared?.journal?.maChiaSe, shareCode);

      const publicPhoto = await request('GET', photoQuery, { expected: 200, raw: true });
      assert.ok(publicPhoto.headers.get('content-type')?.includes('image/png'));

      // Disable sharing -> both shared view and photo return 404 again.
      await request('PUT', `/so-tay/${journalId}/chia-se`, {
        token: member,
        json: { congKhai: false },
        expected: 200,
      });
      await request('GET', `/so-tay/chia-se/${shareCode}`, { expected: 404 });
      await request('GET', photoQuery, { expected: 404, raw: true });

      await request('PUT', `/so-tay/${journalId}`, {
        token: member,
        json: {
          tieuDe: `[${runTag}] Nhật ký đã sửa`,
          noiDung: 'Nội dung sau cập nhật.',
          ngayGhi: tripStartDate,
          anhBiaPath: journalPhoto,
          videoPath: null,
        },
        expected: 204,
      });
    } finally {
      await request('DELETE', `/so-tay/${journalId}`, { token: member, expected: 204 });
    }
  });

  // ---------------------------------------------------------------------------
  // 7. GPS Check-In Eligibility, Validation, Deduplication & Privacy
  // ---------------------------------------------------------------------------
  await step('check-in-gps-dedup-and-privacy', async () => {
    const { data: summary } = await request('GET', '/check-in/tong-quan', { token: member, expected: 200 });
    await request('GET', '/check-in/dau-chan', { token: member, expected: 200 });
    await request('POST', '/check-in/gan', {
      token: member,
      json: { viDo: daiNoi.viDo, kinhDo: daiNoi.kinhDo, banKinhM: 25000, gioiHan: 10 },
      expected: 200,
    });

    const todayIds = new Set(summary?.daCheckInHomNayIds ?? []);
    const candidate = places.find((p) => !todayIds.has(p.diSanId)) ?? null;
    const altPlace = places.find((p) => candidate && p.diSanId !== candidate.diSanId) ?? places[1];

    const target = candidate ?? places[0];

    // Out-of-radius eligibility & submission check.
    const farLat = Math.min(89, Number(target.viDo) + 1);
    const { data: farEval } = await request('POST', '/check-in/kiem-tra', {
      token: member,
      json: { diSanId: target.diSanId, viDo: farLat, kinhDo: Number(target.kinhDo), saiSoGpsM: 10 },
      expected: 200,
    });
    assert.equal(farEval?.trongBanKinh, false);
    assert.equal(farEval?.hopLe, false);

    // Poor GPS accuracy eligibility check.
    const { data: badGps } = await request('POST', '/check-in/kiem-tra', {
      token: member,
      json: { diSanId: target.diSanId, viDo: Number(target.viDo), kinhDo: Number(target.kinhDo), saiSoGpsM: 999 },
      expected: 200,
    });
    assert.equal(badGps?.gpsDatChuan, false);
    assert.equal(badGps?.hopLe, false);

    // Out-of-radius POST /api/check-in must fail with 400.
    await request('POST', '/check-in', {
      token: member,
      json: {
        diSanId: target.diSanId,
        maYeuCau: crypto.randomUUID(),
        viDo: farLat,
        kinhDo: Number(target.kinhDo),
        saiSoGpsM: 10,
        ghiChu: 'Out of radius check',
        anhPath: null,
        videoPath: null,
      },
      expected: 400,
    });

    if (candidate) {
      const { data: okEval } = await request('POST', '/check-in/kiem-tra', {
        token: member,
        json: { diSanId: candidate.diSanId, viDo: Number(candidate.viDo), kinhDo: Number(candidate.kinhDo), saiSoGpsM: 10 },
        expected: 200,
      });
      assert.equal(okEval?.hopLe, true, 'unchecked-in heritage at exact coordinates must be eligible');

      const checkInKey = crypto.randomUUID();
      const checkInBody = {
        diSanId: candidate.diSanId,
        maYeuCau: checkInKey,
        viDo: Number(candidate.viDo),
        kinhDo: Number(candidate.kinhDo),
        saiSoGpsM: 10,
        ghiChu: `[${runTag}] GPS check-in`,
        anhPath: null,
        videoPath: null,
      };

      const { data: receipt } = await request('POST', '/check-in', {
        token: member,
        json: checkInBody,
        expected: 200,
      });
      assert.ok(Number.isInteger(receipt?.checkInId) && receipt.checkInId > 0);
      assert.equal(receipt.diSanId, candidate.diSanId);

      // Idempotent replay with same MaYeuCau and DiSanId returns identical CheckInId.
      const { data: replayed } = await request('POST', '/check-in', {
        token: member,
        json: checkInBody,
        expected: 200,
      });
      assert.equal(replayed?.checkInId, receipt.checkInId, 'check-in replay must return identical checkInId');

      // Reusing same MaYeuCau for a different heritage returns 409 (SQL 51104).
      await request('POST', '/check-in', {
        token: member,
        json: {
          ...checkInBody,
          diSanId: altPlace.diSanId,
          viDo: Number(altPlace.viDo),
          kinhDo: Number(altPlace.kinhDo),
        },
        expected: 409,
      });

      // Same-day duplicate check-in with a new MaYeuCau returns 409 (SQL 51108).
      await request('POST', '/check-in', {
        token: member,
        json: { ...checkInBody, maYeuCau: crypto.randomUUID() },
        expected: 409,
      });

      // Detail & cross-user privacy.
      const { data: detail } = await request('GET', `/check-in/${receipt.checkInId}`, {
        token: member,
        expected: 200,
      });
      assert.equal(detail?.checkInId, receipt.checkInId);
      await request('GET', `/check-in/${receipt.checkInId}`, { token: other, expected: 404 });
      await request('GET', `/cong-dong/check-in/${receipt.checkInId}`, { token: member, expected: 200 });
    } else {
      // Repeatable fallback when every public heritage site has already been checked in today.
      const { data: dupEval } = await request('POST', '/check-in/kiem-tra', {
        token: member,
        json: { diSanId: target.diSanId, viDo: Number(target.viDo), kinhDo: Number(target.kinhDo), saiSoGpsM: 10 },
        expected: 200,
      });
      assert.equal(dupEval?.daCheckInHomNay, true);
      await request('POST', '/check-in', {
        token: member,
        json: {
          diSanId: target.diSanId,
          maYeuCau: crypto.randomUUID(),
          viDo: Number(target.viDo),
          kinhDo: Number(target.kinhDo),
          saiSoGpsM: 10,
          ghiChu: `[${runTag}] Duplicate day check`,
          anhPath: null,
          videoPath: null,
        },
        expected: 409,
      });
      const existingId = dupEval?.checkInHomNayId;
      if (existingId) {
        await request('GET', `/check-in/${existingId}`, { token: member, expected: 200 });
        await request('GET', `/check-in/${existingId}`, { token: other, expected: 404 });
      }
    }
  });

  // ---------------------------------------------------------------------------
  // 8. Favorites Idempotency, Recommendations & Heritage Quiz
  // ---------------------------------------------------------------------------
  await step('favorites-recommendations-and-quiz', async () => {
    const favPlace = places.find((p) => p.slug === 'dai-noi-hue') ?? places[0];
    const { data: initial } = await request('GET', `/di-san/${favPlace.diSanId}/yeu-thich`, {
      token: member,
      expected: 200,
    });
    const wasFavorited = Boolean(initial?.daLuu);

    try {
      // Idempotent double-add.
      await request('PUT', `/di-san/${favPlace.diSanId}/yeu-thich`, { token: member, expected: 204 });
      await request('PUT', `/di-san/${favPlace.diSanId}/yeu-thich`, { token: member, expected: 204 });

      const { data: stateOn } = await request('GET', `/di-san/${favPlace.diSanId}/yeu-thich`, {
        token: member,
        expected: 200,
      });
      assert.equal(stateOn?.daLuu, true);

      const { data: favList } = await request('GET', '/di-san/yeu-thich/toi', { token: member, expected: 200 });
      assert.ok(Array.isArray(favList) && favList.some((d) => d.diSanId === favPlace.diSanId));

      await request('DELETE', `/di-san/${favPlace.diSanId}/yeu-thich`, { token: member, expected: 204 });
      const { data: stateOff } = await request('GET', `/di-san/${favPlace.diSanId}/yeu-thich`, {
        token: member,
        expected: 200,
      });
      assert.equal(stateOff?.daLuu, false);
    } finally {
      if (wasFavorited) {
        await request('PUT', `/di-san/${favPlace.diSanId}/yeu-thich`, { token: member, expected: 204 });
      }
    }

    await request('GET', '/goi-y/so-thich', { token: member, expected: 200 });
    await request('POST', '/goi-y/tuong-tac', {
      token: member,
      json: { maSuKien: crypto.randomUUID(), loai: 'XEM', diSanId: favPlace.diSanId },
      expected: 204,
    });
    const { data: rec } = await request('GET', '/goi-y?gioiHan=5', { token: member, expected: 200 });
    assert.ok(Array.isArray(rec?.muc), 'recommendations must return muc list');

    // Reading quiz on Đại Nội Huế (seeded in DauChanDiSan.sql).
    const { data: quiz } = await request('GET', `/di-san/${daiNoi.diSanId}/bai-kiem-tra`, {
      token: member,
      expected: 200,
    });
    if (Array.isArray(quiz?.cauHoi) && quiz.cauHoi.length > 0) {
      const traLoi = quiz.cauHoi.map((q) => ({
        cauHoiId: q.cauHoiId,
        luaChonId: q.luaChon[0].luaChonId,
      }));
      const { data: grade } = await request('POST', `/di-san/${daiNoi.diSanId}/bai-kiem-tra`, {
        token: member,
        json: { traLoi },
        expected: 200,
      });
      assert.equal(grade?.tong, quiz.cauHoi.length);
      assert.equal(typeof grade?.soDung, 'number');
    }
  });

  // ---------------------------------------------------------------------------
  // 9. Partner Experience, Admin Publish, Booking Deduplication & Transitions
  // ---------------------------------------------------------------------------
  await step('partner-experience-approval-and-booking-lifecycle', async () => {
    // Non-partner member cannot access partner endpoints.
    await request('GET', '/doi-tac/toi', { token: member, expected: 403 });

    const { data: myPartners } = await request('GET', '/doi-tac/toi', { token: partner, expected: 200 });
    const managed = myPartners?.find((p) => p.coTheSua === true);
    assert.ok(managed?.doiTacId > 0, 'demo partner account must manage at least one active partner');

    const expSlug = `e2e-exp-${runId}`;
    const { data: exp } = await request('POST', `/doi-tac/${managed.doiTacId}/trai-nghiem`, {
      token: partner,
      json: {
        diSanId: daiNoi.diSanId,
        slug: expSlug,
        ten: `[${runTag}] Trải nghiệm kiểm thử`,
        moTa: 'Trải nghiệm tạm phục vụ kiểm thử luồng đối tác, duyệt và đặt chỗ.',
        diaDiemTapTrung: 'Cổng Ngọ Môn',
        thoiLuongPhut: 90,
        giaMoiNguoi: 150000,
        anhBiaPath: null,
        videoPath: null,
        guiDuyet: true,
      },
      expected: 201,
    });
    const expId = exp?.traiNghiemId;
    assert.ok(Number.isInteger(expId) && expId > 0);
    assert.equal(exp?.trangThai, 'CHO_DUYET');

    try {
      // Add future open slot (+21 days).
      const startUtc = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000);
      startUtc.setUTCSeconds(0, 0);
      const endUtc = new Date(startUtc.getTime() + 90 * 60 * 1000);
      const { data: slot } = await request('POST', `/doi-tac/${managed.doiTacId}/trai-nghiem/${expId}/lich`, {
        token: partner,
        json: {
          batDauUtc: startUtc.toISOString(),
          ketThucUtc: endUtc.toISOString(),
          sucChua: 6,
          trangThai: 'MO',
        },
        expected: 200,
      });
      const slotId = slot?.lichTraiNghiemId;
      assert.ok(Number.isInteger(slotId) && slotId > 0);

      // Unapproved experience must not be publicly accessible yet.
      await request('GET', `/trai-nghiem/${expSlug}`, { expected: 404 });

      // Moderator (KIEM_DUYET_VAN_HOA) cannot publish experiences (Admin-only).
      await request('PUT', `/quan-tri/trai-nghiem/${expId}/cong-khai`, {
        token: moderator,
        json: { congKhai: true },
        expected: 403,
      });

      // Admin previews and approves with optimistic PhienBan check.
      const { data: preview } = await request('GET', `/quan-tri/trai-nghiem/${expId}/xem-truoc`, {
        token: admin,
        expected: 200,
      });
      const expVersion = preview?.traiNghiem?.phienBan;
      assert.ok(isNonEmptyString(expVersion));

      await request('PUT', `/quan-tri/trai-nghiem/${expId}/cong-khai`, {
        token: admin,
        json: { congKhai: true, trangThaiCu: 'CHO_DUYET', phienBan: expVersion },
        expected: 204,
      });

      const { data: pubDetail } = await request('GET', `/trai-nghiem/${expSlug}`, { expected: 200 });
      const pubSlot = pubDetail?.lich?.find((l) => l.lichTraiNghiemId === slotId);
      assert.equal(pubSlot?.soChoCon, 6, 'new open slot must expose 6 remaining seats');

      // Member creates booking with MaYeuCau.
      const bookingKey = crypto.randomUUID();
      const bookingBody = {
        lichTraiNghiemId: slotId,
        soNguoi: 2,
        maYeuCau: bookingKey,
        ghiChu: `[${runTag}] Đặt chỗ kiểm thử`,
      };
      const { data: booking } = await request('POST', '/yeu-cau-tham-gia', {
        token: member,
        json: bookingBody,
        expected: 200,
      });
      const bookingId = booking?.yeuCauId;
      assert.ok(Number.isInteger(bookingId) && bookingId > 0);
      assert.equal(booking?.trangThai, 'CHO_XAC_NHAN');

      // Idempotent replay with identical MaYeuCau & payload returns identical YeuCauId.
      const { data: replayBooking } = await request('POST', '/yeu-cau-tham-gia', {
        token: member,
        json: bookingBody,
        expected: 200,
      });
      assert.equal(replayBooking?.yeuCauId, bookingId, 'booking replay must return identical yeuCauId');

      // Reusing MaYeuCau with different payload returns 409 (SQL 51121).
      await request('POST', '/yeu-cau-tham-gia', {
        token: member,
        json: { ...bookingBody, soNguoi: 3 },
        expected: 409,
      });

      // Second active booking by same user on same slot with new MaYeuCau returns 409 (SQL 51123).
      await request('POST', '/yeu-cau-tham-gia', {
        token: member,
        json: { ...bookingBody, maYeuCau: crypto.randomUUID() },
        expected: 409,
      });

      // Authorization checks on booking read & status transitions.
      await request('GET', `/yeu-cau-tham-gia/${bookingId}`, { token: other, expected: 404 });
      await request('PUT', `/yeu-cau-tham-gia/${bookingId}/trang-thai`, {
        token: other,
        json: { trangThaiMoi: 'DA_HUY' },
        expected: 403,
      });
      await request('PUT', `/yeu-cau-tham-gia/${bookingId}/trang-thai`, {
        token: member,
        json: { trangThaiMoi: 'DA_XAC_NHAN' },
        expected: 403,
      });

      // Partner sees request and confirms it -> remaining seats drop from 6 to 4.
      const { data: partnerRequests } = await request('GET', `/doi-tac/${managed.doiTacId}/yeu-cau`, {
        token: partner,
        expected: 200,
      });
      assert.ok(partnerRequests?.muc?.some((r) => r.yeuCauId === bookingId), 'partner queue must list member booking');

      const { data: confirmed } = await request('PUT', `/yeu-cau-tham-gia/${bookingId}/trang-thai`, {
        token: partner,
        json: { trangThaiMoi: 'DA_XAC_NHAN' },
        expected: 200,
      });
      assert.equal(confirmed?.trangThai, 'DA_XAC_NHAN');

      const { data: afterConfirm } = await request('GET', `/trai-nghiem/${expSlug}`, { expected: 200 });
      assert.equal(
        afterConfirm?.lich?.find((l) => l.lichTraiNghiemId === slotId)?.soChoCon,
        4,
        'confirming 2 seats must reduce soChoCon from 6 to 4',
      );

      // Member cancels before start -> remaining seats return to 6.
      const { data: cancelled } = await request('PUT', `/yeu-cau-tham-gia/${bookingId}/trang-thai`, {
        token: member,
        json: { trangThaiMoi: 'DA_HUY' },
        expected: 200,
      });
      assert.equal(cancelled?.trangThai, 'DA_HUY');

      const { data: afterCancel } = await request('GET', `/trai-nghiem/${expSlug}`, { expected: 200 });
      assert.equal(
        afterCancel?.lich?.find((l) => l.lichTraiNghiemId === slotId)?.soChoCon,
        6,
        'cancelling booking must restore soChoCon to 6',
      );
    } finally {
      // Unpublish test experience so the public catalog remains clean across repeated runs.
      await request('PUT', `/quan-tri/trai-nghiem/${expId}/cong-khai`, {
        token: admin,
        json: { congKhai: false },
        expected: [204, 400],
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 10. Heritage Contributions, Deduplication, Reviewer Media & Moderation
  // ---------------------------------------------------------------------------
  await step('contributions-dedup-reviewer-media-and-moderation', async () => {
    const contribPhoto = await uploadPng(member, `contrib-${runId}.png`);
    const photoQuery = `/media?path=${encodeURIComponent(contribPhoto)}`;

    // Moderator cannot read unattached user media before a pending contribution references it.
    await request('GET', photoQuery, { token: moderator, expected: 404, raw: true });

    const contribKey = crypto.randomUUID();
    const contribBody = {
      maYeuCau: contribKey,
      loai: 'BO_SUNG',
      tieuDe: `[${runTag}] Ghi chú kiến trúc bổ sung`,
      noiDung: 'Nội dung kiểm thử đóng góp cộng đồng và quyền xem ảnh chờ duyệt.',
      diSanId: daiNoi.diSanId,
      anhPath: contribPhoto,
      urlNguon: null,
    };

    const { data: submitted } = await request('POST', '/dong-gop-di-san', {
      token: member,
      json: contribBody,
      expected: 201,
    });
    const contribId = submitted?.dongGopId;
    assert.ok(Number.isInteger(contribId) && contribId > 0);
    assert.equal(submitted?.trangThai, 'CHO_DUYET');

    // Idempotent replay with same MaYeuCau & identical payload returns 200 + same ID.
    const { data: replayContrib } = await request('POST', '/dong-gop-di-san', {
      token: member,
      json: contribBody,
      expected: 200,
    });
    assert.equal(replayContrib?.dongGopId, contribId);

    // Payload mismatch on reused MaYeuCau returns 409.
    await request('POST', '/dong-gop-di-san', {
      token: member,
      json: { ...contribBody, tieuDe: `[${runTag}] Tiêu đề khác` },
      expected: 409,
    });

    // Privacy & RBAC.
    await request('GET', `/dong-gop-di-san/${contribId}`, { token: other, expected: 404 });
    await request('GET', photoQuery, { token: other, expected: 404, raw: true });
    await request('GET', '/quan-tri/dong-gop-di-san', { token: member, expected: 403 });
    await request('GET', '/quan-tri/dong-gop-di-san', { token: partner, expected: 403 });

    // Moderator CAN inspect pending contribution and its attached awaiting-review image.
    const { data: modView } = await request('GET', `/quan-tri/dong-gop-di-san/${contribId}`, {
      token: moderator,
      expected: 200,
    });
    assert.equal(modView?.dongGopId, contribId);

    const modPhoto = await request('GET', photoQuery, { token: moderator, expected: 200, raw: true });
    assert.ok(modPhoto.headers.get('content-type')?.includes('image/png'));

    // Moderator rejects (keeps public heritage sources clean across runs).
    const { data: reviewed } = await request('PUT', `/quan-tri/dong-gop-di-san/${contribId}/duyet`, {
      token: moderator,
      json: { quyetDinh: 'TU_CHOI', slug: null, lyDo: `[${runTag}] Đóng góp kiểm thử tự động` },
      expected: 200,
    });
    assert.equal(reviewed?.trangThai, 'TU_CHOI');

    // Once no longer CHO_DUYET, moderator loses access to the private uploaded photo.
    await request('GET', photoQuery, { token: moderator, expected: 404, raw: true });

    // Member cannot withdraw an already-reviewed contribution (409).
    await request('PUT', `/dong-gop-di-san/${contribId}/rut`, { token: member, expected: 409 });

    // Member withdraw workflow + idempotency + moderator conflict guard.
    const { data: withdrawable } = await request('POST', '/dong-gop-di-san', {
      token: member,
      json: {
        maYeuCau: crypto.randomUUID(),
        loai: 'BO_SUNG',
        tieuDe: `[${runTag}] Ghi chú rút lại`,
        noiDung: 'Kiểm thử thành viên tự rút đóng góp đang chờ duyệt.',
        diSanId: daiNoi.diSanId,
      },
      expected: 201,
    });
    await request('PUT', `/dong-gop-di-san/${withdrawable.dongGopId}/rut`, { token: member, expected: 204 });
    await request('PUT', `/dong-gop-di-san/${withdrawable.dongGopId}/rut`, { token: member, expected: 204 });
    await request('PUT', `/quan-tri/dong-gop-di-san/${withdrawable.dongGopId}/duyet`, {
      token: moderator,
      json: { quyetDinh: 'TU_CHOI', slug: null, lyDo: 'Đã rút trước khi duyệt' },
      expected: 409,
    });
  });

  // ---------------------------------------------------------------------------
  // 11. Admin Operations, RBAC Matrix & AI FAQ RowVersion CRUD
  // ---------------------------------------------------------------------------
  await step('admin-operations-rbac-and-faq-crud', async () => {
    // Non-admin roles must be denied on admin-only routes.
    for (const nonAdmin of [member, partner, moderator]) {
      await request('GET', '/quan-tri/tai-khoan', { token: nonAdmin, expected: 403 });
      await request('GET', '/quan-tri/trang-thai', { token: nonAdmin, expected: 403 });
      await request('GET', '/quan-tri/ai/faq', { token: nonAdmin, expected: 403 });
    }

    const { data: accounts } = await request('GET', '/quan-tri/tai-khoan', { token: admin, expected: 200 });
    assert.ok(accounts?.tong >= 5 && Array.isArray(accounts?.muc), 'admin account listing must include seeded accounts');

    // Admin self-lockout guard.
    await request('PUT', `/quan-tri/tai-khoan/${profiles.adminProfile.nguoiDungId}/truy-cap`, {
      token: admin,
      json: { hoatDong: false },
      expected: 403,
    });

    await request('GET', '/quan-tri/trang-thai', { token: admin, expected: 200 });
    await request(
      'GET',
      `/quan-tri/thong-ke?tu=${isoDateOffset(-30)}&den=${isoDateOffset(0)}`,
      { token: admin, expected: 200 },
    );
    await request('GET', '/quan-tri/ai/nguon', { token: admin, expected: 200 });
    await request('GET', '/quan-tri/ai/thong-ke', { token: admin, expected: 200 });

    // AI FAQ CRUD with rowversion conflict verification and full cleanup.
    const { data: faq } = await request('POST', '/quan-tri/ai/faq', {
      token: admin,
      json: {
        cauHoi: `[${runTag}] Câu hỏi kiểm thử FAQ?`,
        traLoi: 'Trả lời tạm cho bài kiểm thử quản trị.',
        urlNguon: null,
        hoatDong: false,
        phienBan: null,
      },
      expected: 201,
    });
    const faqId = faq?.faqId;
    const faqV1 = faq?.phienBan;
    assert.ok(Number.isInteger(faqId) && faqId > 0);
    assert.ok(isNonEmptyString(faqV1));

    try {
      await request('PUT', `/quan-tri/ai/faq/${faqId}`, {
        token: admin,
        json: {
          cauHoi: `[${runTag}] Câu hỏi kiểm thử FAQ (sửa)?`,
          traLoi: 'Nội dung FAQ sau khi cập nhật.',
          urlNguon: null,
          hoatDong: false,
          phienBan: faqV1,
        },
        expected: 204,
      });

      // Stale PhienBan must fail with 409 Conflict.
      await request('PUT', `/quan-tri/ai/faq/${faqId}`, {
        token: admin,
        json: {
          cauHoi: `[${runTag}] Stale update`,
          traLoi: 'Should conflict.',
          urlNguon: null,
          hoatDong: false,
          phienBan: faqV1,
        },
        expected: 409,
      });
    } finally {
      const { data: faqs } = await request('GET', '/quan-tri/ai/faq', { token: admin, expected: 200 });
      const current = faqs?.find((x) => x.faqId === faqId);
      if (current?.phienBan) {
        await request('DELETE', `/quan-tri/ai/faq/${faqId}?phienBan=${encodeURIComponent(current.phienBan)}`, {
          token: admin,
          expected: 204,
        });
      }
    }
  });

  return { chatId, mediaPath, passed };
}
