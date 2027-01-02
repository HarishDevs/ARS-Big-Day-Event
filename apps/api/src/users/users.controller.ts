import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import { ROLES, type RoleCode } from '@bigday/shared-types';
import { pageSchema, userCreateSchema, userImportSchema, userUpdateSchema, type UserCreate, type UserImport, type UserUpdate } from '@bigday/validation';
import type { Request } from 'express';
import { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { UsersService } from './users.service.js';

const querySchema = pageSchema.extend({
  search: z.string().trim().max(100).default(''),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  role: z.enum(Object.keys(ROLES) as [RoleCode, ...RoleCode[]]).optional(),
});

@RequirePermission('users.manage')
@Controller('admin/users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get() list(@Query(new ZodPipe(querySchema)) query: z.output<typeof querySchema>) { return this.users.list(query); }
  @Get(':id') one(@Param('id', ParseUUIDPipe) id: string) { return this.users.one(id); }
  @Post() create(@Body(new ZodPipe(userCreateSchema)) body: UserCreate, @Admin() admin: AdminAccess, @Req() req: Request) { return this.users.create(body, admin, req); }
  @Put(':id') update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(userUpdateSchema)) body: UserUpdate, @Admin() admin: AdminAccess, @Req() req: Request) {
    return this.users.update(id, body, admin, req);
  }
  @Post('import') @HttpCode(200) import(@Body(new ZodPipe(userImportSchema)) body: UserImport, @Admin() admin: AdminAccess, @Req() req: Request) { return this.users.import(body, admin, req); }
  @Post(':id/revoke-sessions') @HttpCode(200) revoke(@Param('id', ParseUUIDPipe) id: string, @Admin() admin: AdminAccess, @Req() req: Request) {
    return this.users.revokeSessions(id, admin, req);
  }
}
