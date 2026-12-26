import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req } from '@nestjs/common';
import type { DealerDetail, DealerSummary, Page } from '@bigday/shared-types';
import type { Dealer } from '@bigday/database';
import { dealerCreateSchema, dealerUpdateSchema } from '@bigday/validation';
import type { Request } from 'express';
import type { z } from 'zod';
import { Admin, dealerFilter, requireDealer, RequirePermission, type AdminAccess } from '../access/access.js';
import { AuditService } from '../audit/audit.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { literal, listSchema, pageOf, slice, uniqueCode, type ListQuery } from '../common/list.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { retryDeadlock } from '../common/rate-limit.service.js';
import { DatabaseService } from '../database/database.module.js';

const select = { id: true, code: true, name: true, city: true, status: true } as const;
const auditView = ({ code, name, address, city, state, contactPerson, email, status }: Dealer) => ({ code, name, address, city, state, contactPerson, email, status });

@Controller('admin/dealers')
export class DealersController {
  constructor(private readonly database: DatabaseService, private readonly crypto: CryptoService, private readonly audit: AuditService) {}

  @RequirePermission('dealers.view') @Get()
  list(@Admin() admin: AdminAccess, @Query(new ZodPipe(listSchema)) q: ListQuery): Promise<Page<DealerSummary>> {
    const id = dealerFilter(admin, 'dealers.manage');
    const where = {
      ...(id && { id }), ...(q.status && { status: q.status }),
      ...(q.search && { OR: [{ name: { contains: literal(q.search) } }, { code: { contains: literal(q.search) } }, { city: { contains: literal(q.search) } }] }),
    };
    const { dealer } = this.database.client;
    return pageOf(q, dealer.findMany({ where, select, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...slice(q) }), dealer.count({ where }));
  }

  @RequirePermission('dealers.view') @Get(':id')
  async one(@Admin() admin: AdminAccess, @Param('id', ParseUUIDPipe) id: string): Promise<DealerDetail> {
    requireDealer(admin, id, 'dealers.manage');
    return this.view(await this.database.client.dealer.findUniqueOrThrow({ where: { id } }), admin);
  }

  @RequirePermission('dealers.manage') @Post()
  create(@Body(new ZodPipe(dealerCreateSchema)) { mobile, ...data }: z.output<typeof dealerCreateSchema>, @Admin() admin: AdminAccess, @Req() req: Request): Promise<DealerDetail> {
    return uniqueCode(retryDeadlock(() => this.database.client.$transaction(async tx => {
      const dealer = await tx.dealer.create({ data: { ...data, mobileEncrypted: mobile && this.crypto.encrypt(mobile) } });
      await this.audit.record(tx, req, { action: 'dealer.create', entityType: 'dealer', entityId: dealer.id, dealerId: dealer.id, actorUserId: admin.userId, after: auditView(dealer) });
      return this.view(dealer, admin);
    })));
  }

  @RequirePermission('dealers.manage') @Put(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(dealerUpdateSchema)) { mobile, ...data }: z.output<typeof dealerUpdateSchema>, @Admin() admin: AdminAccess, @Req() req: Request): Promise<DealerDetail> {
    return retryDeadlock(() => this.database.client.$transaction(async tx => {
      const before = await tx.dealer.findUniqueOrThrow({ where: { id } });
      const dealer = await tx.dealer.update({ where: { id }, data: { ...data, mobileEncrypted: mobile && this.crypto.encrypt(mobile) } });
      await this.audit.record(tx, req, { action: 'dealer.update', entityType: 'dealer', entityId: id, dealerId: id, actorUserId: admin.userId, before: auditView(before), after: auditView(dealer) });
      return this.view(dealer, admin);
    }));
  }

  private view(d: Dealer, admin: AdminAccess): DealerDetail {
    return { id: d.id, ...auditView(d), mobile: d.mobileEncrypted && admin.permissions.has('dealers.manage') ? this.crypto.decrypt(d.mobileEncrypted) : null };
  }
}
