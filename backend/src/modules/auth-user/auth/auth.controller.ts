import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator';
import type { AuthenticatedUser } from '../../../common/interfaces/authenticated-request.interface';
import { AuthService, type RequestMeta } from './auth.service';
import {
  AuthUserDto,
  LoginResponseDto,
  LogoutResponseDto,
  PendingRegistrationDto,
} from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResendRegistrationCodeDto, VerifyRegistrationDto } from './dto/verify-registration.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  @ResponseMessage('Đã gửi mã xác thực tới email đăng ký')
  @ApiOperation({
    summary: 'Đăng ký bước 1: kiểm tra thông tin và gửi mã xác thực tới email, chưa tạo tài khoản (gửi kèm "role" → 400)',
  })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({ status: 202, description: 'Đã gửi mã, chờ xác thực', type: PendingRegistrationDto })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ hoặc có trường không được phép' })
  @ApiResponse({ status: 409, description: 'Email hoặc số điện thoại đã được sử dụng' })
  @ApiResponse({ status: 429, description: 'Gửi quá nhiều yêu cầu' })
  @ApiResponse({ status: 503, description: 'Không gửi được email xác thực' })
  register(@Body() dto: RegisterDto): Promise<PendingRegistrationDto> {
    return this.authService.register(dto);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register/verify')
  @HttpCode(HttpStatus.CREATED)
  @ResponseMessage('Đăng ký tài khoản thành công')
  @ApiOperation({ summary: 'Đăng ký bước 2: nhập đúng mã trong email → tạo tài khoản (server luôn gán CUSTOMER)' })
  @ApiBody({ type: VerifyRegistrationDto })
  @ApiResponse({ status: 201, description: 'Tạo tài khoản thành công', type: AuthUserDto })
  @ApiResponse({ status: 400, description: 'Mã sai, hết hạn hoặc đã nhập sai quá số lần cho phép' })
  @ApiResponse({ status: 409, description: 'Email hoặc số điện thoại vừa được tài khoản khác sử dụng' })
  @ApiResponse({ status: 410, description: 'Phiên đăng ký không còn hiệu lực, cần đăng ký lại' })
  @ApiResponse({ status: 429, description: 'Gửi quá nhiều yêu cầu' })
  verifyRegistration(@Body() dto: VerifyRegistrationDto, @Req() req: Request): Promise<AuthUserDto> {
    return this.authService.verifyRegistration(dto, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('register/resend')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đã gửi lại mã xác thực')
  @ApiOperation({ summary: 'Gửi lại mã xác thực đăng ký; mã cũ hết hiệu lực' })
  @ApiBody({ type: ResendRegistrationCodeDto })
  @ApiResponse({ status: 200, type: PendingRegistrationDto })
  @ApiResponse({ status: 410, description: 'Phiên đăng ký không còn hiệu lực, cần đăng ký lại' })
  @ApiResponse({ status: 429, description: 'Chưa hết thời gian chờ hoặc đã gửi quá nhiều mã' })
  @ApiResponse({ status: 503, description: 'Không gửi được email xác thực' })
  resendRegistrationCode(@Body() dto: ResendRegistrationCodeDto): Promise<PendingRegistrationDto> {
    return this.authService.resendRegistrationCode(dto.registrationId);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đăng nhập thành công')
  @ApiOperation({ summary: 'Đăng nhập bằng Email hoặc Số điện thoại' })
  @ApiBody({ type: LoginDto })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công', type: LoginResponseDto })
  @ApiResponse({ status: 400, description: 'Dữ liệu không hợp lệ' })
  @ApiResponse({ status: 401, description: 'Tên đăng nhập hoặc mật khẩu không đúng' })
  @ApiResponse({ status: 403, description: 'Tài khoản bị khóa / ngừng hoạt động / chờ kích hoạt' })
  @ApiResponse({ status: 429, description: 'Gửi quá nhiều yêu cầu' })
  login(@Body() dto: LoginDto, @Req() req: Request): Promise<LoginResponseDto> {
    return this.authService.login(dto, this.meta(req));
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ResponseMessage('Đăng xuất thành công')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Đăng xuất: thu hồi access token hiện tại (jti) và ghi nhật ký' })
  @ApiResponse({ status: 200, type: LogoutResponseDto })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập, token hết hạn hoặc đã bị thu hồi' })
  logout(@CurrentUser() user: AuthenticatedUser, @Req() req: Request): Promise<LogoutResponseDto> {
    return this.authService.logout(user, this.meta(req));
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Thông tin tài khoản đang đăng nhập' })
  @ApiResponse({ status: 200, type: AuthUserDto })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập hoặc token hết hạn' })
  me(@CurrentUser('userId') userId: string): Promise<AuthUserDto> {
    return this.authService.getProfile(userId);
  }

  private meta(req: Request): RequestMeta {
    return { ip: req.ip, userAgent: req.get('user-agent') };
  }
}
