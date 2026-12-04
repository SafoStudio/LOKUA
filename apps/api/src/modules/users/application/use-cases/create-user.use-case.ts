import type { User } from '../../domain/index.js';
import type { UserRepository, CreateUserData } from '../index.js';

export class CreateUserUseCase {
  constructor(private readonly userRepository: UserRepository) {}

  async execute(data: CreateUserData): Promise<User> {
    return this.userRepository.create(data);
  }
}
