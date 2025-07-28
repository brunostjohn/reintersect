-- AlterTable
ALTER TABLE "TeamMessageBoardPost" ALTER COLUMN "title" TYPE JSON USING 
  CASE 
    WHEN "title" IS NULL THEN NULL
    ELSE json_build_object(
      'type', 'doc',
      'content', json_build_array(
        json_build_object(
          'type', 'paragraph',
          'content', json_build_array(
            json_build_object(
              'type', 'text',
              'text', "title"
            )
          )
        )
      )
    )
  END; 