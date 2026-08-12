import { db, ObjectId } from '../../infrastructure/mongodb.mjs'
import Mongo from '../Helpers/Mongo.mjs'
import OError from '@overleaf/o-error'
import { Project } from '../../models/Project.mjs'
import LockManager from '../../infrastructure/LockManager.mjs'
import { DeletedProject } from '../../models/DeletedProject.mjs'
import { callbackifyAll } from '@overleaf/promise-utils'
import ProjectEntityMongoUpdateHandler from './ProjectEntityMongoUpdateHandler.mjs'
import CollaboratorsGetter from '../Collaborators/CollaboratorsGetter.mjs'

const { normalizeQuery } = Mongo

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const ProjectGetter = {
  async getProject(projectId, projection = {}) {
    if (projectId == null) {
      throw new Error('no project id provided')
    }
    if (typeof projection !== 'object') {
      throw new Error('projection is not an object')
    }

    if (projection.rootFolder || Object.keys(projection).length === 0) {
      return await LockManager.promises.runWithLock(
        ProjectEntityMongoUpdateHandler.LOCK_NAMESPACE,
        projectId,
        () => ProjectGetter.getProjectWithoutLock(projectId, projection)
      )
    } else {
      return await ProjectGetter.getProjectWithoutLock(projectId, projection)
    }
  },

  async getProjectWithoutLock(projectId, projection = {}) {
    if (projectId == null) {
      throw new Error('no project id provided')
    }
    if (typeof projection !== 'object') {
      throw new Error('projection is not an object')
    }

    const query = normalizeQuery(projectId)

    let project
    try {
      project = await db.projects.findOne(query, { projection })
    } catch (error) {
      OError.tag(error, 'error getting project', {
        query,
        projection,
      })
      throw error
    }

    return project
  },

  async getProjectIdByReadAndWriteToken(token) {
    const project = await Project.findOne(
      { 'tokens.readAndWrite': token },
      { _id: 1 }
    ).exec()

    if (project == null) {
      return
    }

    return project._id
  },

  /**
   * @return {Promise<any>}
   */
  async findAllUsersProjects(userId, fields) {
    const ownedProjects = await Project.find(
      { owner_ref: userId },
      fields
    ).exec()

    const projects =
      await CollaboratorsGetter.promises.getProjectsUserIsMemberOf(
        userId,
        fields
      )

    const result = {
      owned: ownedProjects || [],
      readAndWrite: projects.readAndWrite || [],
      readOnly: projects.readOnly || [],
      tokenReadAndWrite: projects.tokenReadAndWrite || [],
      tokenReadOnly: projects.tokenReadOnly || [],
      review: projects.review || [],
    }

    // Remove duplicate projects. The order of result values is determined by the order they occur.
    const tempAddedProjectsIds = new Set()
    const filteredProjects = Object.entries(result).reduce((prev, current) => {
      const [key, projects] = current

      prev[key] = []

      projects.forEach((project) => {
        const projectId = project._id.toString()

        if (!tempAddedProjectsIds.has(projectId)) {
          prev[key].push(project)
          tempAddedProjectsIds.add(projectId)
        }
      })

      return prev
    }, {})

    return filteredProjects
  },

  async existUsersDebugProjectsOlderThan(userId, days) {
    const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

    const exists = await Project.exists({
      owner_ref: userId,
      'overleaf.isDebugCopyOf': { $type: 'objectId' },
      lastUpdated: { $lt: cutoffDate },
    })

    return Boolean(exists)
  },

  async findAllDebugProjects(fields) {
    return Project.find(
      {
        'overleaf.isDebugCopyOf': { $type: 'objectId' },
      },
      fields
    )
      .limit(500)
      .populate('owner_ref', ['email', 'name'])
      .exec()
  },

  /**
   * Return all projects with the given name that belong to the given user.
   *
   * Projects include the user's own projects as well as collaborations with
   * read/write access.
   */
  async findUsersProjectsByName(userId, projectName) {
    const allProjects = await ProjectGetter.findAllUsersProjects(
      userId,
      'name archived trashed'
    )

    const { owned, readAndWrite } = allProjects
    const projects = owned.concat(readAndWrite)
    const lowerCasedProjectName = projectName.toLowerCase()
    return projects.filter(
      (project) => project.name.toLowerCase() === lowerCasedProjectName
    )
  },

  async getAdminProjects({
    search = '',
    ownerEmail = '',
    page = 1,
    limit = 25,
  } = {}) {
    page = Math.max(Number.parseInt(page, 10) || 1, 1)
    limit = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100)
    search = search.trim()
    ownerEmail = ownerEmail.trim().toLowerCase()

    const query = {}
    if (search) {
      const matcher = new RegExp(escapeRegExp(search), 'i')
      query.$or = [{ name: matcher }]
      if (ObjectId.isValid(search)) {
        query.$or.push({ _id: new ObjectId(search) })
      }
    }
    if (ownerEmail) {
      const owner = await db.users.findOne(
        { email: ownerEmail },
        { projection: { _id: 1 } }
      )
      if (!owner) {
        return { projects: [], owners: new Map(), total: 0, page, limit }
      }
      query.owner_ref = owner._id
    }

    const [projects, total] = await Promise.all([
      db.projects
        .find(query, {
          projection: {
            _id: 1,
            name: 1,
            owner_ref: 1,
            lastUpdated: 1,
            compiler: 1,
            archived: 1,
          },
        })
        .sort({ lastUpdated: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      db.projects.countDocuments(query),
    ])

    const ownerIds = [
      ...new Set(projects.map((project) => project.owner_ref?.toString())),
    ]
      .filter(Boolean)
      .map((ownerId) => new ObjectId(ownerId))
    const ownerList = ownerIds.length
      ? await db.users
          .find(
            { _id: { $in: ownerIds } },
            { projection: { email: 1, first_name: 1, last_name: 1 } }
          )
          .toArray()
      : []
    const owners = new Map(
      ownerList.map((owner) => [owner._id.toString(), owner])
    )

    return { projects, owners, total, page, limit }
  },

  async getUsersDeletedProjects(userId) {
    return await DeletedProject.find({
      'deleterData.deletedProjectOwnerId': userId,
    }).exec()
  },
}

export default {
  ...callbackifyAll(ProjectGetter),
  promises: ProjectGetter,
}
