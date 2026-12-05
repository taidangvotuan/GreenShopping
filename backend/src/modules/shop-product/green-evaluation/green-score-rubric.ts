/** Mốc chấm theo mã ổn định của bộ tiêu chí mặc định. */
export const GREEN_SCORE_GUIDANCE: Readonly<Record<string, string | undefined>> = {
  RECYCLED_MATERIAL:
    'Chấm theo phần trăm khối lượng nguyên liệu tái chế hoặc tái tạo đã xác minh. ' +
    '0 điểm khi không xác minh được thành phần nào; 25, 50, 75 và 100 điểm tương ứng với 25%, 50%, 75% và 100% khối lượng.',
  ECO_PACKAGING:
    '0 điểm khi chưa xác minh được khả năng thu hồi; 25 khi thu hồi được một phần; 50 khi phần lớn có thể tái chế hoặc tái sử dụng; ' +
    '75 khi tất cả thành phần có thể tái chế hoặc tái sử dụng và có hướng dẫn xử lý; 100 khi có quy trình thu hồi hoặc tái sử dụng đã xác minh.',
  LOW_CARBON_PRODUCTION:
    '0 điểm khi thiếu số liệu phát thải; 25 khi có số liệu đường cơ sở; 50 khi đo được mức giảm; ' +
    '75 khi mức giảm đã được kiểm chứng; 100 khi phạm vi kiểm chứng bao gồm mọi công đoạn phát thải đáng kể.',
  DURABILITY_REPAIR:
    '0 điểm khi thiếu thông tin độ bền hoặc sửa chữa; 25 khi có bảo hành hoặc kết quả thử độ bền; ' +
    '50 khi chứng minh được độ bền và các bộ phận hao mòn có thể thay thế; 75 khi có hướng dẫn sửa và linh kiện; ' +
    '100 khi tuổi thọ và cam kết hỗ trợ sửa chữa dài hạn đã được xác minh.',
};
