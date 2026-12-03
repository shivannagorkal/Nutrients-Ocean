import { MembersService } from '../services/members.service.js';

export class MembersController {
  static async listMembers(req, res, next) {
    try {
      const members = await MembersService.listMembers();
      return res.status(200).json({ members });
    } catch (err) {
      next(err);
    }
  }

  static async createMember(req, res, next) {
    try {
      const member = await MembersService.createMember(req.body, req.user.email);
      return res.status(201).json({ member });
    } catch (err) {
      next(err);
    }
  }

  static async updateMember(req, res, next) {
    try {
      const member = await MembersService.updateMember(req.params.id, req.body, req.user.email);
      return res.status(200).json({ member });
    } catch (err) {
      next(err);
    }
  }
}

export default MembersController;
