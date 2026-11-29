import {createTaskRepository} from '../core/agenda/repository';
import {repository} from '../core/repository';
export const agenda=createTaskRepository(repository.database);
