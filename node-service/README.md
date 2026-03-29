# Open Claw Node Agent

> AI Agent điều khiển WordPress và các web service qua Telegram — chạy độc lập, không cần cài PHP plugin.

## Kiến trúc

```
Telegram Bot (Telegraf)
       ↓
ReAct Agent Kernel (Reason → Act → Observe)
       ↓
Tools:
  ├── WordPress REST API (posts, pages, categories, users)
  ├── WooCommerce REST API (products, orders, customers)
  └── Web Search (DuckDuckGo / Google CSE)
       ↓
LLM: OpenAI | Anthropic Claude | Google Gemini
```

## Yêu cầu

- Node.js 18+
- WordPress 6.4+ với Application Passwords bật sẵn
- Telegram Bot Token (từ @BotFather)
- API key của một LLM provider (Gemini có free tier)

## Cài đặt

```bash
cd node-service
npm install
cp .env.example .env
# Điền các giá trị vào .env
node index.js
```

## Cấu hình WordPress

1. Vào **WP Admin → Users → Edit** tài khoản admin
2. Cuộn xuống **Application Passwords**
3. Tạo mới: đặt tên "Open Claw Node", nhấn **Add**
4. Sao chép password (dạng `xxxx xxxx xxxx xxxx xxxx xxxx`) vào `WP_APP_PASSWORD`

## Cấu hình Telegram

1. Nhắn @BotFather: `/newbot` → đặt tên → lấy token
2. Nhắn @userinfobot để lấy Chat ID của bạn
3. Điền vào `.env`

## Thêm Tools mới

Tạo file trong `src/tools/` với interface:

```js
export const myTool = {
  name: 'my_tool_name',
  description: 'Mô tả tool...',
  schema: { type: 'object', properties: { ... }, required: [...] },
  requiresConfirmation(params) { return false; },
  async execute(params) { return { result: '...' }; },
};
```

Đăng ký trong `src/tools/index.js`:
```js
manager.register(myTool);
```

## Lệnh Telegram

| Lệnh | Mô tả |
|------|-------|
| `/start` | Hiển thị trợ giúp |
| `/reset` | Xóa session hiện tại |
| `/status` | Xem trạng thái session |
| Văn bản tự nhiên | Gửi lệnh cho AI agent |

## Ví dụ

```
"Tạo category Công Nghệ"
"Viết bài về AI trends 2025, lưu draft"
"Cho tôi xem danh sách sản phẩm"
"Tạo 3 sản phẩm áo thun giá 250000đ"
"Cập nhật đơn hàng #123 sang completed"
```
