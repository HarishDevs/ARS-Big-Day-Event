import { Body, Controller, Get, HttpCode, Param, ParseEnumPipe, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { DELETE_KINDS, type DeleteKind } from '@bigday/shared-types';
import type { Request } from 'express';
import { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DeletingService } from './deleting.service.js';

const confirmSchema = z.object({ confirm: z.string().max(200) });
const kindPipe = new ParseEnumPipe(Object.fromEntries(DELETE_KINDS.map(k => [k, k])) as Record<DeleteKind, DeleteKind>, { errorHttpStatusCode: 404 });

@Controller('admin/delete')
export class DeletingController {
  constructor(private readonly deleting: DeletingService) {}

  @RequirePermission('data.delete') @Get(':kind/:id')
  preview(@Param('kind', kindPipe) kind: DeleteKind, @Param('id', ParseUUIDPipe) id: string) { return this.deleting.preview(kind, id); }
  @RequirePermission('data.delete') @Post(':kind/:id') @HttpCode(200)
  remove(@Param('kind', kindPipe) kind: DeleteKind, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(confirmSchema)) { confirm }: z.output<typeof confirmSchema>, @Admin() admin: AdminAccess, @Req() req: Request) {
    return this.deleting.remove(kind, id, confirm, admin, req);
  }
}
