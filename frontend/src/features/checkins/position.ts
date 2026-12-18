export function position(): Promise<GeolocationCoordinates> {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext || !navigator.geolocation) {
      reject(new Error('Định vị cần trình duyệt hỗ trợ GPS và kết nối HTTPS hoặc localhost.')); return
    }
    navigator.geolocation.getCurrentPosition(p => resolve(p.coords), error => {
      const message = error.code === 1 ? 'Bạn chưa cho phép định vị. Hãy bật quyền Vị trí cho trang này rồi thử lại.'
        : error.code === 3 ? 'Lấy GPS quá thời gian. Hãy ra nơi thoáng và bấm lấy lại vị trí.'
        : 'Thiết bị chưa xác định được vị trí. Kiểm tra dịch vụ vị trí rồi thử lại.'
      reject(new Error(message))
    }, { enableHighAccuracy: true, timeout: 16000, maximumAge: 0 })
  })
}
